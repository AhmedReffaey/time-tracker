import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

type IconName = ComponentProps<typeof Ionicons>['name'];

function StateLayout({
  icon,
  tone,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  tone: 'primary' | 'danger';
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors, spacing } = useTheme();
  const bg = tone === 'danger' ? colors.dangerSoft : colors.primarySoft;
  const fg = tone === 'danger' ? colors.danger : colors.primary;
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.huge, paddingHorizontal: spacing.xxl, gap: spacing.md }}>
      <View
        style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={28} color={fg} />
      </View>
      <Text variant="heading" align="center">
        {title}
      </Text>
      {message ? (
        <Text color="textMuted" align="center" style={{ maxWidth: 300 }}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" size="md" fullWidth={false} style={{ marginTop: spacing.sm }} />
      ) : null}
    </View>
  );
}

export function EmptyState(props: { icon: IconName; title: string; message?: string; actionLabel?: string; onAction?: () => void }) {
  return <StateLayout tone="primary" {...props} />;
}

export function ErrorState({ error, onRetry, title = 'Something went wrong' }: { error: unknown; onRetry: () => void; title?: string }) {
  return (
    <StateLayout
      tone="danger"
      icon="cloud-offline-outline"
      title={title}
      message={errorMessage(error)}
      actionLabel="Try again"
      onAction={onRetry}
    />
  );
}
