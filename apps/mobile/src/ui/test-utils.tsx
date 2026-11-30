import { render } from '@testing-library/react-native';

import { ThemeProvider } from './theme/ThemeProvider';

import type { ThemePreference } from './theme/theme';
import type { Script } from './theme/tokens/typography';
import type { ReactElement } from 'react';

/** Renders inside a ThemeProvider. Tests only; not exported from '@ui'. */
export function renderWithTheme(
  ui: ReactElement,
  {
    preference = 'light',
    script = 'latin',
  }: { preference?: ThemePreference; script?: Script } = {},
) {
  return render(
    <ThemeProvider preference={preference} script={script}>
      {ui}
    </ThemeProvider>,
  );
}
