import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import type { BreakCompliance, BreakRuleDto } from '@/api/types';
import { Card, Text } from '@/components/ui';
import { describeRule } from '@/lib/break-rules';
import { formatDuration } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

/** The statutory break rules, with a check mark for the ones the current shift satisfies. */
export function BreakRulesCard({
  rules,
  workedMinutes,
  breakMinutes,
  compliance,
}: {
  rules: BreakRuleDto[];
  workedMinutes: number | null;
  breakMinutes: number;
  compliance: BreakCompliance | null;
}) {
  const { colors, spacing } = useTheme();
  const sorted = [...rules].sort((a, b) => a.minWorkMinutes - b.minWorkMinutes);

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
        <Ionicons name="cafe-outline" size={18} color={colors.primary} />
        <Text variant="heading" style={{ flex: 1 }}>
          Break rules
        </Text>
        {compliance ? (
          <Text variant="label" color={compliance.compliant ? 'success' : 'danger'}>
            {formatDuration(breakMinutes)} taken
          </Text>
        ) : null}
      </View>

      <View style={{ gap: spacing.md }}>
        {sorted.map((rule) => {
          const applies = workedMinutes !== null && workedMinutes >= rule.minWorkMinutes;
          const met = breakMinutes >= rule.requiredBreakMinutes;
          const icon = workedMinutes === null ? 'ellipse-outline' : met ? 'checkmark-circle' : applies ? 'close-circle' : 'ellipse-outline';
          const color = workedMinutes === null ? colors.textSubtle : met ? colors.success : applies ? colors.danger : colors.textSubtle;
          return (
            <View key={rule.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name={icon} size={20} color={color} />
              <Text variant="label" style={{ flex: 1 }}>
                {describeRule(rule)}
              </Text>
            </View>
          );
        })}
        {sorted.length === 0 ? (
          <Text variant="label" color="textMuted">
            No break rules configured.
          </Text>
        ) : null}
      </View>

      <Text variant="caption" color="textMuted" style={{ marginTop: spacing.md }}>
        Missing break time is deducted automatically when you clock out.
      </Text>
    </Card>
  );
}
