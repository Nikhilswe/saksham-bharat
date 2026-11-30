import { darkColors, lightColors, type ColorTokens } from './tokens/colors';
import { elevation } from './tokens/elevation';
import { duration, pressScale, springs } from './tokens/motion';
import { layout, radius, spacing } from './tokens/scale';
import { typeScale, type Script } from './tokens/typography';

export type ColorScheme = 'light' | 'dark';
/** What the user chose in Profile. `system` follows the OS. */
export type ThemePreference = 'system' | ColorScheme;

export interface Theme {
  scheme: ColorScheme;
  script: Script;
  colors: ColorTokens;
  spacing: typeof spacing;
  radius: typeof radius;
  layout: typeof layout;
  elevation: typeof elevation;
  typography: typeof typeScale;
  motion: { duration: typeof duration; springs: typeof springs; pressScale: number };
  glass: { blurType: 'light' | 'dark'; blurAmount: number };
}

export function createTheme(scheme: ColorScheme, script: Script = 'latin'): Theme {
  return {
    scheme,
    script,
    colors: scheme === 'dark' ? darkColors : lightColors,
    spacing,
    radius,
    layout,
    elevation,
    typography: typeScale,
    motion: { duration, springs, pressScale },
    glass:
      scheme === 'dark'
        ? { blurType: 'dark', blurAmount: 24 }
        : { blurType: 'light', blurAmount: 20 },
  };
}

export function resolveScheme(
  preference: ThemePreference,
  system: ColorScheme | null | undefined,
): ColorScheme {
  if (preference !== 'system') return preference;
  return system === 'dark' ? 'dark' : 'light';
}
