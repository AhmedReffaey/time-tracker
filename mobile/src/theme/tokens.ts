/**
 * Design tokens — the single source of colors, spacing, radii and type.
 * Screens never hardcode a color: they read `useTheme().colors`.
 */

export const palette = {
  indigo500: '#5B5BD6',
  indigo400: '#7C7CF0',
  green600: '#16A34A',
  green500: '#22C55E',
  amber500: '#F59E0B',
  amber400: '#FBBF24',
  red500: '#E5484D',
  red400: '#F87171',
  white: '#FFFFFF',
} as const;

export interface ColorTokens {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  skeleton: string;
  overlay: string;
  tabBar: string;
}

export const lightColors: ColorTokens = {
  background: '#F5F6FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F2F8',
  border: '#E4E7EF',
  text: '#0F172A',
  textMuted: '#5B6477',
  textSubtle: '#94A3B8',
  primary: palette.indigo500,
  primarySoft: '#ECECFB',
  onPrimary: palette.white,
  success: palette.green600,
  successSoft: '#E7F6EC',
  warning: '#D97706',
  warningSoft: '#FEF3E2',
  danger: palette.red500,
  dangerSoft: '#FDECEC',
  skeleton: '#E6E9F1',
  overlay: 'rgba(15, 23, 42, 0.45)',
  tabBar: '#FFFFFF',
};

export const darkColors: ColorTokens = {
  background: '#0B0D12',
  surface: '#151821',
  surfaceMuted: '#1C2030',
  border: '#262B3A',
  text: '#F1F5F9',
  textMuted: '#A1AABB',
  textSubtle: '#667085',
  primary: palette.indigo400,
  primarySoft: '#23244A',
  onPrimary: palette.white,
  success: palette.green500,
  successSoft: '#11291B',
  warning: palette.amber400,
  warningSoft: '#2E2412',
  danger: palette.red400,
  dangerSoft: '#341A1C',
  skeleton: '#222737',
  overlay: 'rgba(0, 0, 0, 0.6)',
  tabBar: '#11141C',
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const typography = {
  display: { fontFamily: fonts.bold, fontSize: 46, lineHeight: 54, letterSpacing: -1 },
  title: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.4 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  subheading: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  overline: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.8, textTransform: 'uppercase' },
} as const;

export type TypographyVariant = keyof typeof typography;
export type ColorName = keyof ColorTokens;
