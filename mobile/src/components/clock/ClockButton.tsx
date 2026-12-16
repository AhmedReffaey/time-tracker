import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export type ClockState = 'off' | 'working' | 'break';

const SIZE = 216;

/** The big round clock-in / clock-out button with the live timer inside. */
export function ClockButton({
  state,
  timer,
  caption,
  loading,
  onPress,
}: {
  state: ClockState;
  timer: string;
  caption: string;
  loading: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const pulse = useSharedValue(0);
  const running = state !== 'off';

  useEffect(() => {
    if (running) {
      pulse.value = 0;
      pulse.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false);
    } else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
  }, [running, pulse]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: running ? 0.35 * (1 - pulse.value) : 0,
    transform: [{ scale: 1 + pulse.value * 0.18 }],
  }));

  const accent = state === 'off' ? colors.primary : state === 'break' ? colors.warning : colors.danger;
  const label = state === 'off' ? 'Clock in' : 'Clock out';

  return (
    <View style={styles.wrapper}>
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: accent, backgroundColor: accent }, ringStyle]} />
      <View style={[styles.track, { borderColor: state === 'off' ? colors.primarySoft : `${accent}33` }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={running ? `${label}. Running for ${timer}` : label}
          accessibilityState={{ busy: loading, disabled: loading }}
          disabled={loading}
          onPress={onPress}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: state === 'off' ? colors.primary : colors.surface,
              borderColor: accent,
              borderWidth: state === 'off' ? 0 : 3,
              transform: [{ scale: pressed ? 0.97 : 1 }],
              shadowColor: accent,
            },
          ]}>
          {loading ? (
            <ActivityIndicator size="large" color={state === 'off' ? colors.onPrimary : accent} />
          ) : state === 'off' ? (
            <>
              <Ionicons name="finger-print" size={46} color={colors.onPrimary} />
              <Text variant="heading" style={{ color: colors.onPrimary, marginTop: 6 }}>
                {label}
              </Text>
              <Text variant="caption" style={{ color: colors.onPrimary, opacity: 0.85 }}>
                {caption}
              </Text>
            </>
          ) : (
            <>
              <Text variant="overline" style={{ color: accent }}>
                {state === 'break' ? 'On break' : 'Working'}
              </Text>
              <Text variant="display" tabular style={{ fontSize: 40, lineHeight: 48, marginVertical: 2 }} adjustsFontSizeToFit numberOfLines={1}>
                {timer}
              </Text>
              <View style={styles.row}>
                <Ionicons name="stop-circle" size={16} color={colors.danger} />
                <Text variant="label" color="danger">
                  {label}
                </Text>
              </View>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', justifyContent: 'center', width: SIZE + 48, height: SIZE + 48, alignSelf: 'center' },
  ring: { position: 'absolute', width: SIZE + 24, height: SIZE + 24, borderRadius: (SIZE + 24) / 2, borderWidth: 2 },
  track: {
    width: SIZE + 24,
    height: SIZE + 24,
    borderRadius: (SIZE + 24) / 2,
    borderWidth: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
