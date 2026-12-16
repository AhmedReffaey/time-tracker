import { Image } from 'expo-image';
import { View } from 'react-native';
import { initials } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export function Avatar({ name, url, size = 44 }: { name: string | null | undefined; url?: string | null; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={name ? `${name}'s avatar` : 'Avatar'}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {url ? (
        <Image source={{ uri: url }} style={{ width: size, height: size }} contentFit="cover" transition={150} />
      ) : (
        <Text style={{ color: colors.primary, fontFamily: 'Inter_700Bold', fontSize: size * 0.38 }}>{initials(name)}</Text>
      )}
    </View>
  );
}
