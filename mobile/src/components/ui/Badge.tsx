import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import type { EntryStatus } from '@/api/types';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: BadgeTone;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const { colors, radii } = useTheme();
  const map: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: colors.surfaceMuted, fg: colors.textMuted },
    primary: { bg: colors.primarySoft, fg: colors.primary },
    success: { bg: colors.successSoft, fg: colors.success },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
  };
  const { bg, fg } = map[tone];
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: bg,
        borderRadius: radii.pill,
        paddingHorizontal: 8,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text variant="caption" style={{ color: fg, fontFamily: 'Inter_600SemiBold' }}>
        {label}
      </Text>
    </View>
  );
}

const STATUS: Record<EntryStatus, { label: string; tone: BadgeTone; icon: ComponentProps<typeof Ionicons>['name'] }> = {
  pending: { label: 'Pending', tone: 'warning', icon: 'time-outline' },
  approved: { label: 'Approved', tone: 'success', icon: 'checkmark-circle' },
  corrected: { label: 'Corrected', tone: 'primary', icon: 'create-outline' },
};

export function StatusBadge({ status }: { status: EntryStatus }) {
  const s = STATUS[status];
  return <Badge label={s.label} tone={s.tone} icon={s.icon} />;
}
