import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { createTheme, resolveScheme, type Theme, type ThemePreference } from './theme';

import type { Script } from './tokens/typography';

const ThemeContext = createContext<Theme | null>(null);

export interface ThemeProviderProps {
  /** User override from Profile; defaults to following the OS. */
  preference?: ThemePreference;
  /** Script of the current UI locale; picks the font family. */
  script?: Script;
  children: ReactNode;
}

export function ThemeProvider({
  preference = 'system',
  script = 'latin',
  children,
}: ThemeProviderProps) {
  const system = useColorScheme();
  const scheme = resolveScheme(preference, system);
  const theme = useMemo(() => createTheme(scheme, script), [scheme, script]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside <ThemeProvider>');
  return theme;
}
