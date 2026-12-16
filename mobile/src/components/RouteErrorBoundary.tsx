import type { ErrorBoundaryProps } from 'expo-router';
import { View } from 'react-native';
import { ErrorState } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Shown by Expo Router instead of a blank screen when a screen crashes while rendering. */
export function RouteErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <ErrorState error={error} onRetry={() => void retry()} title="This screen ran into a problem" />
    </View>
  );
}
