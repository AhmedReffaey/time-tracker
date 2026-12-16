import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { entriesApi, queryKeys } from '@/api/endpoints';
import type { TimeEntryDto } from '@/api/types';
import { EntryRow } from '@/components/entries/EntryRow';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import {
  Card,
  EmptyState,
  ErrorState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionTitle,
  SegmentedControl,
  SkeletonCard,
  Text,
} from '@/components/ui';
import { addDays, formatDuration, formatWeekRange, relativeDayLabel, startOfDay, startOfWeek, toIsoDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

type Mode = 'week' | 'all';
const PAGE_SIZE = 20;

interface DayGroup {
  key: string;
  date: Date;
  entries: TimeEntryDto[];
  workedMinutes: number;
  overtimeMinutes: number;
}

function groupByDay(entries: TimeEntryDto[]): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const entry of entries) {
    const date = startOfDay(new Date(entry.clockIn));
    const key = toIsoDate(date);
    let group = map.get(key);
    if (!group) {
      group = { key, date, entries: [], workedMinutes: 0, overtimeMinutes: 0 };
      map.set(key, group);
    }
    group.entries.push(entry);
    group.workedMinutes += entry.metrics.workedMinutes;
    group.overtimeMinutes += entry.metrics.overtimeMinutes;
  }
  return [...map.values()].sort((a, b) => b.key.localeCompare(a.key));
}

/** A render crash shows a recoverable error state instead of a blank screen. */
export { RouteErrorBoundary as ErrorBoundary } from '@/components/RouteErrorBoundary';

export default function HistoryScreen() {
  const [mode, setMode] = useState<Mode>('week');
  return mode === 'week' ? <WeekView mode={mode} onModeChange={setMode} /> : <AllView mode={mode} onModeChange={setMode} />;
}

function Header({ mode, onModeChange }: { mode: Mode; onModeChange: (m: Mode) => void }) {
  return (
    <>
      <ScreenHeader title="History" subtitle="Your recorded time" />
      <SegmentedControl
        value={mode}
        onChange={onModeChange}
        options={[
          { value: 'week', label: 'By week' },
          { value: 'all', label: 'All entries' },
        ]}
      />
    </>
  );
}

function DaySections({ groups }: { groups: DayGroup[] }) {
  const { spacing } = useTheme();
  return (
    <>
      {groups.map((group) => (
        <View key={group.key}>
          <SectionTitle
            title={relativeDayLabel(group.date)}
            action={
              <Text variant="label" color="textMuted">
                {formatDuration(group.workedMinutes)}
                {group.overtimeMinutes > 0 ? ` · +${formatDuration(group.overtimeMinutes)}` : ''}
              </Text>
            }
          />
          <View style={{ gap: spacing.sm }}>
            {group.entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </View>
        </View>
      ))}
    </>
  );
}

function ListSkeleton() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <SkeletonCard lines={3} />
      <SkeletonCard lines={2} />
      <SkeletonCard lines={2} />
    </View>
  );
}

// -----------------------------------------------------------------------------
// Week view — week navigator, totals, entries per day
// -----------------------------------------------------------------------------
function WeekView({ mode, onModeChange }: { mode: Mode; onModeChange: (m: Mode) => void }) {
  const { colors, spacing } = useTheme();
  const thisWeek = startOfWeek(new Date());
  const [weekStart, setWeekStart] = useState(thisWeek);
  const from = toIsoDate(weekStart);
  const to = toIsoDate(addDays(weekStart, 6));
  const isCurrentWeek = weekStart.getTime() === thisWeek.getTime();

  const query = useQuery({
    queryKey: queryKeys.entriesWeek(from),
    queryFn: () => entriesApi.mine({ from, to, pageSize: 100 }),
  });
  const pull = usePullToRefresh(query.refetch);

  const entries = query.data?.data ?? [];
  const totals = entries.reduce(
    (t, e) => ({
      worked: t.worked + e.metrics.workedMinutes,
      planned: t.planned + e.metrics.plannedMinutes,
      overtime: t.overtime + e.metrics.overtimeMinutes,
      late: t.late + (e.metrics.isLate ? 1 : 0),
    }),
    { worked: 0, planned: 0, overtime: 0, late: 0 },
  );

  const navButton = (icon: 'chevron-back' | 'chevron-forward', label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceMuted,
        opacity: disabled ? 0.35 : 1,
      }}>
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );

  return (
    <Screen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
      <Header mode={mode} onModeChange={onModeChange} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {navButton('chevron-back', 'Previous week', () => setWeekStart(addDays(weekStart, -7)))}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text variant="subheading">{formatWeekRange(weekStart)}</Text>
          <Text variant="caption" color="textMuted">
            {isCurrentWeek ? 'This week' : `${Math.round((thisWeek.getTime() - weekStart.getTime()) / (7 * 86_400_000))} week(s) ago`}
          </Text>
        </View>
        {navButton('chevron-forward', 'Next week', () => setWeekStart(addDays(weekStart, 7)), isCurrentWeek)}
      </View>

      {query.isPending ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} title="Couldn't load this week" />
      ) : (
        <>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <Total label="Worked" value={formatDuration(totals.worked)} />
              <Total label="Planned" value={formatDuration(totals.planned)} />
              <Total label="Overtime" value={totals.overtime > 0 ? `+${formatDuration(totals.overtime)}` : '0m'} accent={totals.overtime > 0} />
              <Total label="Late" value={String(totals.late)} danger={totals.late > 0} />
            </View>
            {totals.planned > 0 ? (
              <View style={{ marginTop: spacing.lg }}>
                <ProgressBar value={totals.worked / totals.planned} color={totals.worked >= totals.planned ? 'success' : 'primary'} />
              </View>
            ) : null}
          </Card>

          {entries.length === 0 ? (
            <EmptyState
              icon="time-outline"
              title="No time recorded"
              message={isCurrentWeek ? 'Clock in on the Clock tab and your entries will show up here.' : 'There are no entries for this week.'}
            />
          ) : (
            <DaySections groups={groupByDay(entries)} />
          )}
        </>
      )}
    </Screen>
  );
}

function Total({ label, value, accent, danger }: { label: string; value: string; accent?: boolean; danger?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text variant="subheading" tabular color={danger ? 'danger' : accent ? 'primary' : 'text'}>
        {value}
      </Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </View>
  );
}

// -----------------------------------------------------------------------------
// All entries — paginated (infinite scroll), grouped per day
// -----------------------------------------------------------------------------
function AllView({ mode, onModeChange }: { mode: Mode; onModeChange: (m: Mode) => void }) {
  const { colors, spacing } = useTheme();
  const query = useInfiniteQuery({
    queryKey: queryKeys.entriesAll,
    queryFn: ({ pageParam }) => entriesApi.mine({ page: pageParam, pageSize: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.pagination.page < last.pagination.totalPages ? last.pagination.page + 1 : undefined,
  });
  const pull = usePullToRefresh(query.refetch);

  const entries = query.data?.pages.flatMap((p) => p.data) ?? [];
  const total = query.data?.pages[0]?.pagination.total ?? 0;

  return (
    <Screen
      refreshing={pull.refreshing}
      onRefresh={pull.onRefresh}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}>
      <Header mode={mode} onModeChange={onModeChange} />

      {query.isPending ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} title="Couldn't load your entries" />
      ) : entries.length === 0 ? (
        <EmptyState icon="time-outline" title="No time recorded yet" message="Clock in on the Clock tab and your entries will show up here." />
      ) : (
        <>
          <Text variant="label" color="textMuted">
            Showing {entries.length} of {total} entries
          </Text>
          <DaySections groups={groupByDay(entries)} />
          {query.hasNextPage ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
              style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
              {query.isFetchingNextPage ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <Text variant="bodyMedium" color="primary">
                  Load more
                </Text>
              )}
            </Pressable>
          ) : (
            <Text variant="caption" color="textSubtle" align="center">
              That&apos;s everything.
            </Text>
          )}
        </>
      )}
    </Screen>
  );
}
