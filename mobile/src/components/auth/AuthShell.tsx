import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Shared frame of the login / register / reset screens. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { colors, spacing, radii } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + spacing.huge,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.xxl,
        }}>
        <View style={{ alignItems: 'flex-start', marginBottom: spacing.xxxl }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: radii.lg,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: spacing.xxl,
              shadowColor: colors.primary,
              shadowOpacity: 0.35,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 8 },
              elevation: 6,
            }}>
            <Ionicons name="time" size={30} color={colors.onPrimary} />
          </View>
          <Text variant="title" accessibilityRole="header">
            {title}
          </Text>
          <Text color="textMuted" style={{ marginTop: spacing.xs }}>
            {subtitle}
          </Text>
        </View>

        <View style={{ gap: spacing.lg }}>{children}</View>

        {footer ? <View style={{ marginTop: 'auto', paddingTop: spacing.xxl, alignItems: 'center' }}>{footer}</View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
