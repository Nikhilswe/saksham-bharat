/**
 * Primitive palette (ADR 0005). Raw values only; components never use these
 * directly. They read semantic colors from `useTheme().colors`.
 */
export const palette = {
  // Neutrals
  white: '#FFFFFF',
  mist50: '#F4F6FA',
  mist100: '#E8EBF3',
  mist200: '#D5DAE6',
  ink900: '#121735',
  ink700: '#3D4263',
  ink600: '#5A6080',
  ink500: '#6B7190',
  night950: '#0E1224',
  night900: '#1A2038',
  night800: '#252C4A',
  night700: '#343C5E',
  fog50: '#F2F4FA',
  fog200: '#C9CEE0',
  fog300: '#A6ADC8',
  fog400: '#9097B3',

  // Calm pastels for tiles and nav (light), with muted deep tones (dark)
  sage300: '#A8D5BA',
  sage800: '#264034',
  sky300: '#A9C9F5',
  sky800: '#24395C',
  lavender300: '#C8B8F0',
  lavender800: '#3A3163',
  peach300: '#F6C9A8',
  peach800: '#55371F',

  // The single accent: a calm jade teal (ADR 0009). Fills and indicators only.
  // Text uses the deeper (light theme) or lighter (dark theme) step.
  accent500: '#2FA89B',
  accent700: '#1D7268',
  accent400: '#56C2B6',
  accent300: '#6ED3C6',
  accent100: '#D3F0EB',
  accent900: '#163A38',

  // Status (fg/bg pairs are contrast-tested)
  info800: '#1F4E8C',
  info100: '#DCE8FA',
  info900: '#1E2E4D',
  progress800: '#8A3D0E',
  progress100: '#FCE3D2',
  progress900: '#43291A',
  success800: '#1D6B45',
  success100: '#D8F0E2',
  success900: '#1C3A2B',
  warning800: '#7A5600',
  warning100: '#FBEFC8',
  warning300: '#F2D58A',
  warning900: '#3D3214',
  danger800: '#A32A2A',
  danger100: '#FADADA',
  danger300: '#F4AFAF',
  danger900: '#4A1F24',
} as const;

/** `#RRGGBB` + alpha (0–1) → `rgba(...)`. */
export function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
