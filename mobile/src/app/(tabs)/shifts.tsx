import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { queryKeys, shiftsApi } from '@/api/endpoints';
import type { ShiftDto } from '@/api/types';
import { Badge, Card, EmptyState, ErrorState, Screen, ScreenHeader, SectionTitle, SkeletonCard, Text } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { formatDuration, formatRelativeFuture, formatTime, relativeDayLabel, startOfDay } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

function groupByDay(shifts: ShiftDto[]): { key: string; date: Date; shifts: ShiftDto[] }[] {
  const groups = new Map<string, { key: string; date: Date; shifts: ShiftDto[] }>();
  for (const shift of shifts) {
    const date = startOfDay(new Date(shift.plannedStart));
    const key = date.toISOString();
    if (!groups.has(key)) groups.set(key, { key, date, shifts: [] });
    groups.get(key)!.shifts.push(shift);
  }
  return [...groups.values()];
}

/** A render crash shows a recoverable error state instead of a blank screen. */
export { RouteErrorBoundary as ErrorBoundary } from '@/components/RouteErrorBoundary';

export default function ShiftsScreen() {
  const { spacing } = useTheme();
  const now = useNow(60_000);
  const query = useQuery({ queryKey: queryKeys.shifts, queryFn: () => shiftsApi.mine() });
  const pull = usePullToRefresh(query.refetch);

  const upcoming = (query.data ?? [])
    .filter((s) => s.status === 'scheduled' && new Date(s.plannedEnd).getTime() > now)
    .sort((a, b) => a.plannedStart.localeCompare(b.plannedStart));
  const next = upcoming[0];
  const totalPlanned = upcoming.reduce((sum, s) => sum + s.plannedMinutes, 0);

  return (
    <Screen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
      <ScreenHeader title="Shifts" subtitle="Your upcoming schedule" />

      {query.isPending ? (
        <View style={{ gap: spacing.md }}>
          <SkeletonCard lines={3} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </View>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} title="Couldn't load your shifts" />
      ) : upcoming.length === 0 ? (
        <EmptyState
          icon="calendar-clear-outline"
          title="No upcoming shifts"
          message="Your manager hasn't planned any shifts for the next weeks yet. Pull down to refresh."
        />
      ) : (
        <>
          {next ? <NextShiftCard shift={next} now={now} /> : null}

          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Stat icon="layers-outline" label="Planned shifts" value={String(upcoming.length)} />
            <Stat icon="hourglass-outline" label="Planned hours" value={formatDuration(totalPlanned)} />
          </View>

          {groupByDay(upcoming).map((group) => (
            <View key={group.key}>
              <SectionTitle title={relativeDayLabel(group.date, new Date(now))} />
              <View style={{ gap: spacing.sm }}>
                {group.shifts.map((shift) => (
                  <ShiftRow key={shift.id} shift={shift} now={now} />
                ))}
              </View>
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

function NextShiftCard({ shift, now }: { shift: ShiftDto; now: number }) {
  const { colors, spacing, radii } = useTheme();
  const running = new Date(shift.plannedStart).getTime() <= now;
  return (
    <View
      style={{
        backgroundColor: colors.primary,
        borderRadius: radii.xl,
        padding: spacing.xl,
        gap: spacing.md,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="overline" style={{ color: colors.onPrimary, opacity: 0.8 }}>
          {running ? 'Current shift' : 'Next shift'}
        </Text>
        <View style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
          <Text variant="caption" style={{ color: colors.onPrimary, fontFamily: 'Inter_600SemiBold' }}>
            {running ? `until ${formatTime(shift.plannedEnd)}` : formatRelativeFuture(new Date(shift.plannedStart), new Date(now))}
          </Text>
        </View>
      </View>
      <View>
        <Text variant="title" style={{ color: colors.onPrimary }}>
          {formatTime(shift.plannedStart)} – {formatTime(shift.plannedEnd)}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.onPrimary, opacity: 0.9 }}>
          {relativeDayLabel(new Date(shift.plannedStart), new Date(now))}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="location" size={16} color={colors.onPrimary} />
        <Text variant="label" style={{ color: colors.onPrimary, flex: 1 }} numberOfLines={1}>
          {shift.location}
        </Text>
        <Text variant="label" style={{ color: colors.onPrimary, opacity: 0.9 }}>
          {formatDuration(shift.plannedMinutes)} work
        </Text>
      </View>
    </View>
  );
}

function ShiftRow({ shift, now }: { shift: ShiftDto; now: number }) {
  const { colors, spacing, radii } = useTheme();
  const running = new Date(shift.plannedStart).getTime() <= now;
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center' }}>
        <View
          style={{
            width: 52,
            paddingVertical: spacing.sm,
            borderRadius: radii.md,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
          }}>
          <Text variant="caption" color="primary">
            {new Date(shift.plannedStart).toLocaleDateString(undefined, { weekday: 'short' })}
          </Text>
          <Text variant="heading" color="primary">
            {new Date(shift.plannedStart).getDate()}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text variant="subheading" tabular>
              {formatTime(shift.plannedStart)} – {formatTime(shift.plannedEnd)}
            </Text>
            {running ? <Badge label="Now" tone="success" /> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="location-outline" size={14} color={colors.textMuted} />
            <Text variant="label" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>
              {shift.location}
            </Text>
          </View>
          {shift.notes ? (
            <Text variant="caption" color="textMuted" numberOfLines={2}>
              {shift.notes}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="subheading">{formatDuration(shift.durationMinutes)}</Text>
          <Text variant="caption" color="textMuted">
            {formatDuration(shift.plannedMinutes)} work
          </Text>
        </View>
      </View>
    </Card>
  );
}

function Stat({ icon, label, value }: { icon: 'layers-outline' | 'hourglass-outline'; label: string; value: string }) {
  const { colors, spacing } = useTheme();
  return (
    <Card style={{ flex: 1 }}>
      <Ionicons name={icon} size={18} color={colors.primary} />
      <Text variant="heading" style={{ marginTop: spacing.sm }}>
        {value}
      </Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </Card>
  );
}
