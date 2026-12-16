import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import type { TimeEntryDto } from '@/api/types';
import { Badge, Card, StatusBadge, Text } from '@/components/ui';
import { formatDuration, formatTime } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

/** One time entry in the history: times, hours, overtime, flags and status. */
export function EntryRow({ entry }: { entry: TimeEntryDto }) {
  const { colors, spacing, radii } = useTheme();
  const m = entry.metrics;

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="subheading" tabular>
              {formatTime(entry.clockIn)}
            </Text>
            <Ionicons name="arrow-forward" size={14} color={colors.textSubtle} />
            <Text variant="subheading" tabular color={entry.clockOut ? 'text' : 'success'}>
              {entry.clockOut ? formatTime(entry.clockOut) : 'Running'}
            </Text>
          </View>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {entry.shift
              ? `Shift ${formatTime(entry.shift.plannedStart)} – ${formatTime(entry.shift.plannedEnd)} · ${entry.shift.location}`
              : 'Unplanned work'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text variant="heading" tabular>
            {formatDuration(m.workedMinutes)}
          </Text>
          {m.overtimeMinutes > 0 ? (
            <Text variant="caption" color="primary">
              +{formatDuration(m.overtimeMinutes)} overtime
            </Text>
          ) : (
            <Text variant="caption" color="textMuted">
              {formatDuration(m.breakMinutes)} break
            </Text>
          )}
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.md }}>
        {m.isOpen ? <Badge label="In progress" tone="success" icon="radio-button-on" /> : <StatusBadge status={entry.status} />}
        {m.isLate ? <Badge label={`Late ${m.lateMinutes} min`} tone="danger" icon="alarm-outline" /> : null}
        {m.overtimeMinutes > 0 ? <Badge label="Overtime" tone="primary" icon="trending-up" /> : null}
        {entry.breakViolation ? (
          <Badge label={`Break missed · −${entry.breakDeficitMinutes} min`} tone="warning" icon="cafe-outline" />
        ) : null}
      </View>

      {entry.correctionNote ? (
        <View
          style={{
            marginTop: spacing.md,
            padding: spacing.md,
            borderRadius: radii.sm,
            backgroundColor: colors.surfaceMuted,
            flexDirection: 'row',
            gap: spacing.sm,
          }}>
          <Ionicons name="create-outline" size={16} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="textMuted">
              Corrected{entry.correctedByName ? ` by ${entry.correctedByName}` : ''}
            </Text>
            <Text variant="label">{entry.correctionNote}</Text>
          </View>
        </View>
      ) : null}
    </Card>
  );
}
