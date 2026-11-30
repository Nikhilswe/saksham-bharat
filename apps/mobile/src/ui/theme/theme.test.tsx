import { render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';

import { Text } from '../components/Text';
import { renderWithTheme } from '../test-utils';

import { createTheme, resolveScheme } from './theme';
import { useTheme } from './ThemeProvider';
import { mixLevels, toBoxShadow, toInnerEdges, elevation } from './tokens/elevation';
import { resolveTextStyle } from './tokens/typography';

function SchemeProbe() {
  const theme = useTheme();
  return <RN.Text testID="scheme">{theme.scheme}</RN.Text>;
}

describe('resolveScheme', () => {
  it.each([
    ['system', 'dark', 'dark'],
    ['system', 'light', 'light'],
    ['system', null, 'light'],
    ['system', undefined, 'light'],
    ['dark', 'light', 'dark'],
    ['light', 'dark', 'light'],
  ] as const)('preference %s + system %s → %s', (preference, system, expected) => {
    expect(resolveScheme(preference, system)).toBe(expected);
  });
});

describe('ThemeProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('follows the OS colour scheme by default', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await renderWithTheme(<SchemeProbe />, { preference: 'system' });
    expect(screen.getByTestId('scheme')).toHaveTextContent('dark');
  });

  it('lets the Profile override win over the OS', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await renderWithTheme(<SchemeProbe />, { preference: 'light' });
    expect(screen.getByTestId('scheme')).toHaveTextContent('light');
  });

  it('throws a clear error when used outside the provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(render(<SchemeProbe />)).rejects.toThrow(
      'useTheme must be used inside <ThemeProvider>',
    );
  });

  it('uses the fixed solid backgrounds from the brief', () => {
    expect(createTheme('light').colors.background).toBe('#F4F6FA');
    expect(createTheme('dark').colors.background).toBe('#0E1224');
    expect(createTheme('light').colors.surface).toBe('#FFFFFF');
    expect(createTheme('dark').colors.surface).toBe('#1A2038');
  });
});

describe('typography', () => {
  it('maps weights to per-weight font families for each script', () => {
    expect(resolveTextStyle('headline', 'latin').fontFamily).toBe('Inter-SemiBold');
    expect(resolveTextStyle('headline', 'devanagari').fontFamily).toBe(
      'NotoSansDevanagari-SemiBold',
    );
  });

  it('gives Devanagari extra line height and no letter spacing', () => {
    const latin = resolveTextStyle('display', 'latin');
    const deva = resolveTextStyle('display', 'devanagari');
    expect(deva.lineHeight ?? 0).toBeGreaterThan(latin.lineHeight ?? 0);
    expect(deva.letterSpacing).toBe(0);
  });

  it('Text caps dynamic type per variant and uses the script font', async () => {
    await renderWithTheme(<Text variant="label">नमस्ते</Text>, { script: 'devanagari' });
    const text = screen.getByText('नमस्ते');
    expect(text.props.maxFontSizeMultiplier).toBe(1.4);
    expect(text).toHaveStyle({ fontFamily: 'NotoSansDevanagari-SemiBold' });
  });
});

describe('elevation', () => {
  it('interpolates between levels', () => {
    const mid = mixLevels(elevation.flat, elevation.raised, 0.5);
    expect(mid.ambient.blurRadius).toBe(elevation.raised.ambient.blurRadius / 2);
    expect(mixLevels(elevation.low, elevation.raised, 1)).toEqual(elevation.raised);
  });

  it('emits ambient, key and contact shadows, stronger in dark mode', () => {
    const light = toBoxShadow(elevation.raised, 'light');
    const dark = toBoxShadow(elevation.raised, 'dark');
    expect(light).toHaveLength(3);
    expect(light.some(l => l.inset)).toBe(false);
    const alpha = (c: unknown) => Number(/([\d.]+)\)$/.exec(String(c))?.[1]);
    expect(alpha(dark[0]?.color)).toBeGreaterThan(alpha(light[0]?.color));
  });

  it('keeps every shadow soft enough not to read as an outline', () => {
    // A tight shadow (blur ≤ 6) must be faint; only wide, blurred shadows may be stronger.
    const tight = (['light', 'dark'] as const).flatMap(scheme =>
      Object.values(elevation)
        .flatMap(level => toBoxShadow(level, scheme))
        .filter(layer => Number(layer.blurRadius) <= 6)
        .map(layer => Number(/([\d.]+)\)$/.exec(String(layer.color))?.[1])),
    );
    expect(Math.max(...tight)).toBeLessThanOrEqual(0.1);
  });

  it('draws inner edges as insets: a lit top rim and a bottom shade', () => {
    const edges = toInnerEdges({ rimLight: '#FFFFFF', innerShade: '#000000' });
    expect(edges).toHaveLength(2);
    expect(edges.every(e => e.inset)).toBe(true);
    expect(Number(edges[0]?.offsetY)).toBeGreaterThan(0);
    expect(Number(edges[1]?.offsetY)).toBeLessThan(0);
  });

  it('sinks on press: lift decreases from resting to pressed levels', () => {
    expect(elevation.raised.lift).toBeGreaterThan(elevation.low.lift);
    expect(mixLevels(elevation.raised, elevation.low, 1).lift).toBe(elevation.low.lift);
  });
});
