import { View } from 'react-native';
import { Skeleton, SkeletonCard } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export function ClockSkeleton() {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ gap: spacing.sm }}>
        <Skeleton width={120} height={12} />
        <Skeleton width={200} height={26} />
      </View>
      <View style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
        <Skeleton width={240} height={240} radius={120} />
        <Skeleton width={180} height={44} radius={12} style={{ marginTop: spacing.xxl }} />
      </View>
      <SkeletonCard lines={4} />
      <SkeletonCard lines={2} />
    </View>
  );
}
