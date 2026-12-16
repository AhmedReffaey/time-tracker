import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/** Inline callout for warnings / info inside a screen. */
export function Banner({
  tone,
  title,
  message,
  icon,
}: {
  tone: 'warning' | 'danger' | 'info' | 'success';
  title: string;
  message?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const { colors, radii, spacing } = useTheme();
  const map = {
    warning: { bg: colors.warningSoft, fg: colors.warning, icon: 'warning-outline' as const },
    danger: { bg: colors.dangerSoft, fg: colors.danger, icon: 'alert-circle-outline' as const },
    info: { bg: colors.primarySoft, fg: colors.primary, icon: 'information-circle-outline' as const },
    success: { bg: colors.successSoft, fg: colors.success, icon: 'checkmark-circle-outline' as const },
  }[tone];
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        gap: spacing.md,
        backgroundColor: map.bg,
        borderRadius: radii.md,
        padding: spacing.md + 2,
        alignItems: 'flex-start',
      }}>
      <Ionicons name={icon ?? map.icon} size={20} color={map.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="subheading" style={{ color: map.fg }}>
          {title}
        </Text>
        {message ? (
          <Text variant="label" color="text">
            {message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
