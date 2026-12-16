import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { errorMessage } from '@/api/client';
import type { TimeEntryDto } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { BreakRulesCard } from '@/components/clock/BreakRulesCard';
import { ClockButton, type ClockState } from '@/components/clock/ClockButton';
import { ClockSkeleton } from '@/components/clock/ClockSkeleton';
import { ShiftComparison } from '@/components/clock/ShiftComparison';
import { Avatar, Banner, Button, Card, ErrorState, Screen, Text, useToast } from '@/components/ui';
import { useClockActions, useClockStatus } from '@/hooks/useClock';
import { useNow } from '@/hooks/useNow';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { breakCompliance, liveTotals } from '@/lib/break-rules';
import { firstName, formatDuration, formatLongDay, formatRelativeFuture, formatTime, formatTimer, greeting } from '@/lib/format';
import { cancelBreakReminder, scheduleBreakReminder } from '@/lib/notifications';
import { useTheme } from '@/theme/ThemeProvider';

/** A render crash shows a recoverable error state instead of a blank screen. */
export { RouteErrorBoundary as ErrorBoundary } from '@/components/RouteErrorBoundary';

export default function ClockScreen() {
  const { user } = useAuth();
  const { spacing, colors } = useTheme();
  const toast = useToast();
  const status = useClockStatus();
  const actions = useClockActions();
  const [summary, setSummary] = useState<TimeEntryDto | null>(null);
  const pull = usePullToRefresh(status.refetch);

  const data = status.data;
  const entry = data?.entry ?? null;
  const activeBreak = entry?.breaks.find((b) => b.endAt === null) ?? null;

  // tick every second while clocked in, every 30 s otherwise ("next shift in …")
  const deviceNow = useNow(entry ? 1000 : 30_000);
  const now = deviceNow + (data?.serverOffsetMs ?? 0);

  const live = entry ? liveTotals(entry, now) : null;
  const compliance = live && data ? breakCompliance(live.workedMinutes, live.breakMinutes, data.breakRules) : null;

  // today's totals = fetched totals with the running entry replaced by its live values
  const entryStartedToday = entry ? new Date(entry.clockIn).toDateString() === new Date(now).toDateString() : false;
  const workedToday = data
    ? data.today.workedMinutes - (entryStartedToday ? (entry?.metrics.workedMinutes ?? 0) : 0) + (live?.workedMinutes ?? 0)
    : 0;
  const breakToday = data
    ? data.today.breakMinutes - (entryStartedToday ? (entry?.metrics.breakMinutes ?? 0) : 0) + (live?.breakMinutes ?? 0)
    : 0;

  // keep the "break due" reminder aligned with the server's view
  // (re-run on every fetch: `next` keeps its reference when unchanged, but "minutes until due" is relative to fetch time)
  const serverNext = data?.breakCompliance?.next ?? null;
  const onBreak = Boolean(activeBreak);
  const fetchedAt = status.dataUpdatedAt;
  useEffect(() => {
    if (!entry || onBreak || !serverNext) {
      void cancelBreakReminder();
      return;
    }
    void scheduleBreakReminder(serverNext.minutesUntilDue, serverNext.requiredBreakMinutes);
  }, [entry, onBreak, serverNext, fetchedAt]);

  const clockState: ClockState = !entry ? 'off' : activeBreak ? 'break' : 'working';

  const doClockIn = () => {
    setSummary(null);
    actions.clockIn.mutate(undefined, {
      onSuccess: (created) =>
        toast.show(
          'success',
          `Clocked in at ${formatTime(created.clockIn)}`,
          created.metrics.isLate ? `You're ${created.metrics.lateMinutes} min late for your shift.` : created.shift ? 'Have a great shift!' : 'No shift planned — counted as unplanned work.',
        ),
      onError: (err) => toast.show('error', "Couldn't clock in", errorMessage(err)),
    });
  };

  const doClockOut = () => {
    actions.clockOut.mutate(undefined, {
      onSuccess: (closed) => {
        setSummary(closed);
        toast.show('success', 'Clocked out', `You worked ${formatDuration(closed.metrics.workedMinutes)} this shift.`);
      },
      onError: (err) => toast.show('error', "Couldn't clock out", errorMessage(err)),
    });
  };

  const confirmClockOut = () => {
    const message = `You've worked ${formatDuration(live?.workedMinutes ?? 0)} so far.${
      compliance && !compliance.compliant
        ? `\n\nYou haven't taken the required ${compliance.requiredMinutes} min break — the missing time will be deducted.`
        : ''
    }`;
    if (Platform.OS === 'web') {
      doClockOut();
      return;
    }
    Alert.alert('Clock out now?', message, [
      { text: 'Keep working', style: 'cancel' },
      { text: 'Clock out', style: 'destructive', onPress: doClockOut },
    ]);
  };

  const toggleBreak = () => {
    if (!entry) return;
    if (activeBreak) {
      actions.endBreak.mutate(activeBreak.id, {
        onSuccess: (b) => toast.show('success', 'Welcome back', `Break of ${formatDuration(b.durationMinutes)} recorded.`),
        onError: (err) => toast.show('error', "Couldn't end the break", errorMessage(err)),
      });
    } else {
      actions.startBreak.mutate(entry.id, {
        onSuccess: () => toast.show('info', 'Enjoy your break', 'The break timer is running.'),
        onError: (err) => toast.show('error', "Couldn't start a break", errorMessage(err)),
      });
    }
  };

  const busy = actions.clockIn.isPending || actions.clockOut.isPending;
  const breakBusy = actions.startBreak.isPending || actions.endBreak.isPending;
  const shift = data?.todayShift ?? null;

  const caption = shift
    ? new Date(shift.plannedStart).getTime() > now
      ? `Shift starts ${formatRelativeFuture(new Date(shift.plannedStart), new Date(now))}`
      : `Shift until ${formatTime(shift.plannedEnd)}`
    : 'No shift planned today';

  return (
    <Screen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="label" color="textMuted">
            {formatLongDay(new Date(now))}
          </Text>
          <Text variant="title" accessibilityRole="header" numberOfLines={1}>
            {greeting(new Date(now))}, {firstName(user?.fullName) || 'there'}
          </Text>
        </View>
        <Avatar name={user?.fullName} url={user?.avatarUrl} size={44} />
      </View>

      {status.isPending ? (
        <ClockSkeleton />
      ) : status.isError || !data ? (
        <ErrorState error={status.error} onRetry={() => void status.refetch()} title="Couldn't load your time clock" />
      ) : (
        <>
          {summary ? <ShiftSummary entry={summary} onDismiss={() => setSummary(null)} /> : null}

          {/* status pill */}
          <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: spacing.md,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor:
                  clockState === 'off' ? colors.surfaceMuted : clockState === 'break' ? colors.warningSoft : colors.successSoft,
              }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: clockState === 'off' ? colors.textSubtle : clockState === 'break' ? colors.warning : colors.success,
                }}
              />
              <Text variant="label" color={clockState === 'off' ? 'textMuted' : clockState === 'break' ? 'warning' : 'success'}>
                {clockState === 'off'
                  ? 'Off the clock'
                  : clockState === 'break'
                    ? `On break since ${formatTime(activeBreak!.startAt)}`
                    : `Working since ${formatTime(entry!.clockIn)}`}
              </Text>
            </View>
          </View>

          <ClockButton
            state={clockState}
            timer={formatTimer(live?.grossMs ?? 0)}
            caption={caption}
            loading={busy}
            onPress={entry ? confirmClockOut : doClockIn}
          />

          {entry ? (
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <MiniStat label="Worked" value={formatDuration(live?.workedMinutes ?? 0)} />
              <MiniStat label="Break" value={live?.activeBreakMs != null ? formatTimer(live.activeBreakMs) : formatDuration(live?.breakMinutes ?? 0)} highlight={Boolean(activeBreak)} />
            </View>
          ) : null}

          {entry ? (
            <Button
              label={activeBreak ? 'End break' : 'Start break'}
              icon={activeBreak ? 'play' : 'cafe'}
              variant={activeBreak ? 'primary' : 'secondary'}
              onPress={toggleBreak}
              loading={breakBusy}
              disabled={busy}
            />
          ) : null}

          {entry && compliance && !activeBreak ? <BreakWarning compliance={compliance} /> : null}

          <ShiftComparison shift={shift} entry={entry} workedTodayMinutes={workedToday} breakTodayMinutes={breakToday} />

          <BreakRulesCard
            rules={data.breakRules}
            workedMinutes={live ? live.workedMinutes : null}
            breakMinutes={live?.breakMinutes ?? 0}
            compliance={compliance}
          />
        </>
      )}
    </Screen>
  );
}

function MiniStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  const { colors, spacing, radii } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        padding: spacing.md,
        borderRadius: radii.md,
        backgroundColor: highlight ? colors.warningSoft : colors.surface,
        borderWidth: 1,
        borderColor: highlight ? 'transparent' : colors.border,
        alignItems: 'center',
        gap: 2,
      }}>
      <Text variant="caption" color={highlight ? 'warning' : 'textMuted'}>
        {label}
      </Text>
      <Text variant="heading" tabular>
        {value}
      </Text>
    </View>
  );
}

function BreakWarning({ compliance }: { compliance: NonNullable<ReturnType<typeof breakCompliance>> }) {
  if (!compliance.compliant) {
    const missing = compliance.requiredMinutes - compliance.takenMinutes;
    return (
      <Banner
        tone="danger"
        title="Break required now"
        message={`You've passed the break threshold: ${compliance.requiredMinutes} min break required, ${compliance.takenMinutes} min taken. Take at least ${missing} more min — otherwise it's deducted at clock-out.`}
      />
    );
  }
  if (compliance.next && compliance.next.minutesUntilDue <= 30) {
    return (
      <Banner
        tone="warning"
        title={`Break due ${compliance.next.minutesUntilDue <= 0 ? 'now' : `in ${formatDuration(compliance.next.minutesUntilDue)}`}`}
        message={`After ${formatDuration(compliance.next.atWorkedMinutes)} of work a ${compliance.next.requiredBreakMinutes} min break is required.`}
      />
    );
  }
  return null;
}

function ShiftSummary({ entry, onDismiss }: { entry: TimeEntryDto; onDismiss: () => void }) {
  const { colors, spacing } = useTheme();
  const m = entry.metrics;
  return (
    <Card style={{ borderColor: entry.breakViolation ? colors.danger : colors.success }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
        <Ionicons
          name={entry.breakViolation ? 'alert-circle' : 'checkmark-circle'}
          size={22}
          color={entry.breakViolation ? colors.danger : colors.success}
        />
        <Text variant="heading" style={{ flex: 1 }}>
          Shift complete
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss summary" hitSlop={10} onPress={onDismiss}>
          <Ionicons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <SummaryValue label="Worked" value={formatDuration(m.workedMinutes)} />
        <SummaryValue label="Break" value={formatDuration(m.breakMinutes)} />
        <SummaryValue label="Overtime" value={m.overtimeMinutes > 0 ? `+${formatDuration(m.overtimeMinutes)}` : '—'} />
      </View>
      {entry.breakViolation ? (
        <View style={{ marginTop: spacing.md }}>
          <Banner
            tone="danger"
            title="Break rule not met"
            message={`${entry.breakDeficitMinutes} min of required break were missing and have been deducted from your worked time.`}
          />
        </View>
      ) : null}
      <Text variant="caption" color="textMuted" style={{ marginTop: spacing.md }}>
        {formatTime(entry.clockIn)} – {entry.clockOut ? formatTime(entry.clockOut) : '…'} · awaiting approval
      </Text>
    </Card>
  );
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 2 }}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="heading" tabular>
        {value}
      </Text>
    </View>
  );
}
