import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { ShiftDto, TimeEntryDto } from '@/api/types';
import { Badge, Card, ProgressBar, Text } from '@/components/ui';
import { formatDuration, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant="subheading" tabular>
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

/** Today's planned shift next to what actually happened. */
export function ShiftComparison({
  shift,
  entry,
  workedTodayMinutes,
  breakTodayMinutes,
}: {
  shift: ShiftDto | null;
  entry: TimeEntryDto | null;
  workedTodayMinutes: number;
  breakTodayMinutes: number;
}) {
  const { colors, spacing } = useTheme();
  const plannedMinutes = shift?.plannedMinutes ?? 0;
  // lateness comes from the server (it applies the configured LATE_GRACE_MINUTES to the linked shift)
  const lateMinutes = entry?.metrics.lateMinutes ?? 0;
  const isLate = entry?.metrics.isLate ?? false;
  const progress = plannedMinutes > 0 ? workedTodayMinutes / plannedMinutes : 0;
  const overtime = Math.max(0, workedTodayMinutes - plannedMinutes);

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg }}>
        <Text variant="heading">Today</Text>
        {shift ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <Ionicons name="location-outline" size={14} color={colors.textMuted} />
            <Text variant="label" color="textMuted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {shift.location}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        {/* Planned */}
        <View style={{ flex: 1, gap: spacing.md, padding: spacing.md, borderRadius: 12, backgroundColor: colors.surfaceMuted }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="calendar-outline" size={16} color={colors.textMuted} />
            <Text variant="overline" color="textMuted">
              Planned
            </Text>
          </View>
          {shift ? (
            <>
              <Row label="Shift" value={`${formatTime(shift.plannedStart)} – ${formatTime(shift.plannedEnd)}`} />
              <Row label="Work time" value={formatDuration(plannedMinutes)} />
              <Row label="Break incl." value={formatDuration(shift.durationMinutes - plannedMinutes)} />
            </>
          ) : (
            <Text variant="label" color="textMuted">
              No shift planned for today. You can still clock in — the time counts as unplanned work.
            </Text>
          )}
        </View>

        {/* Actual */}
        <View style={{ flex: 1, gap: spacing.md, padding: spacing.md, borderRadius: 12, backgroundColor: colors.primarySoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="pulse-outline" size={16} color={colors.primary} />
            <Text variant="overline" color="primary">
              Actual
            </Text>
          </View>
          <Row
            label="Clock-in"
            value={
              entry ? (
                <View style={{ gap: 4 }}>
                  <Text variant="subheading" tabular>
                    {formatTime(entry.clockIn)}
                  </Text>
                  {entry.shiftId ? (
                    isLate ? (
                      <Badge label={`${lateMinutes} min late`} tone="danger" icon="alarm-outline" />
                    ) : (
                      <Badge label="On time" tone="success" icon="checkmark" />
                    )
                  ) : null}
                </View>
              ) : (
                '—'
              )
            }
          />
          <Row label="Worked today" value={formatDuration(workedTodayMinutes)} />
          <Row label="Breaks today" value={formatDuration(breakTodayMinutes)} />
        </View>
      </View>

      {shift ? (
        <View style={{ marginTop: spacing.lg, gap: spacing.xs + 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="caption" color="textMuted">
              {formatDuration(workedTodayMinutes)} of {formatDuration(plannedMinutes)}
            </Text>
            {overtime > 0 ? (
              <Text variant="caption" color="primary">
                +{formatDuration(overtime)} overtime
              </Text>
            ) : (
              <Text variant="caption" color="textMuted">
                {formatDuration(Math.max(0, plannedMinutes - workedTodayMinutes))} left
              </Text>
            )}
          </View>
          <ProgressBar value={progress} color={overtime > 0 ? 'success' : 'primary'} />
        </View>
      ) : null}
    </Card>
  );
}
