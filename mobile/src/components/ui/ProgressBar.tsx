import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';

export function ProgressBar({ value, color = 'primary', height = 8 }: { value: number; color?: ColorName; height?: number }) {
  const { colors, radii } = useTheme();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: radii.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
      <View style={{ width: `${clamped * 100}%`, height, borderRadius: radii.pill, backgroundColor: colors[color] }} />
    </View>
  );
}
