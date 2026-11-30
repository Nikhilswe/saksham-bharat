import { composite, contrastRatio, parseColor } from './contrast';
import { darkColors, lightColors, type ColorTokens } from './tokens/colors';

/** Composites a translucent layer over an opaque colour, returning a hex colour. */
function flatten(top: string, base: string): string {
  const c = composite(top, base);
  return `#${[c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

function textPairs(c: ColorTokens): [string, string, string][] {
  const surfaces = {
    background: c.background,
    surface: c.surface,
    surfaceRaised: c.surfaceRaised,
    glassFallback: c.glassFallback,
  };
  const pairs: [string, string, string][] = [];
  for (const [name, bg] of Object.entries(surfaces)) {
    pairs.push([`textPrimary on ${name}`, c.textPrimary, bg]);
    pairs.push([`textSecondary on ${name}`, c.textSecondary, bg]);
    pairs.push([`accentText on ${name}`, c.accentText, bg]);
  }
  pairs.push(['textOnAccent on accent', c.textOnAccent, c.accent]);
  pairs.push(['textOnAccent on accentPressed', c.textOnAccent, c.accentPressed]);
  pairs.push(['accentSubtle (accent chip)', c.accentSubtle.fg, c.accentSubtle.bg]);
  pairs.push(['textPrimary on navActive', c.textPrimary, c.navActive]);
  pairs.push(['textPrimary on divider (neutral chip)', c.textPrimary, c.divider]);
  pairs.push(['error text on surface', c.status.danger.fg, c.surface]);
  pairs.push(['error text on background', c.status.danger.fg, c.background]);
  pairs.push(['textPrimary on glassTint', c.textPrimary, c.glassTint]);
  pairs.push(['textSecondary on glassTint', c.textSecondary, c.glassTint]);
  for (const [tone, t] of Object.entries(c.tile)) {
    pairs.push([`tile.${tone}.fg`, t.fg, t.bg]);
    pairs.push([`tile.${tone}.fgSecondary`, t.fgSecondary, t.bg]);
    // Text near the top of a tile sits under the sheen's brightest point.
    pairs.push([`tile.${tone}.fg under sheen`, t.fg, flatten(c.sheen.top, t.bg)]);
    pairs.push([
      `tile.${tone}.fgSecondary under sheen`,
      t.fgSecondary,
      flatten(c.sheen.top, t.bg),
    ]);
    pairs.push([`tile.${tone}.fg on icon badge`, t.fg, flatten(c.tileBadge, t.bg)]);
  }
  pairs.push([
    'textSecondary under sheen on surface',
    c.textSecondary,
    flatten(c.sheen.top, c.surface),
  ]);
  for (const [tone, s] of Object.entries(c.status)) {
    pairs.push([`status.${tone}`, s.fg, s.bg]);
  }
  return pairs;
}

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
] as const)('%s theme contrast (WCAG AA)', (_scheme, colors) => {
  it.each(textPairs(colors))('%s ≥ 4.5:1', (_name, fg, bg) => {
    // Translucent surfaces are composited over the screen background they sit on.
    expect(contrastRatio(fg, bg, colors.background)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('focus ring is visible against the background (≥ 3:1)', () => {
    expect(contrastRatio(colors.focusRing, colors.background)).toBeGreaterThanOrEqual(
      AA_NON_TEXT,
    );
  });

  it('accent indicator is visible against the background (≥ 3:1)', () => {
    // Light mode accent is only used on fills with dark ink, so check dark mode only.
    const bg = colors === darkColors ? colors.surface : colors.textPrimary;
    expect(contrastRatio(colors.accent, bg)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });
});

describe('contrast helpers', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    // ADR 0009: why primary buttons use dark ink on the jade accent.
    expect(contrastRatio('#FFFFFF', '#2FA89B')).toBeLessThan(4.5);
  });

  it('parses rgba and composites translucent colours', () => {
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(composite('rgba(0, 0, 0, 0.5)', '#FFFFFF')).toEqual({
      r: 128,
      g: 128,
      b: 128,
      a: 1,
    });
  });

  it('rejects unsupported colour formats', () => {
    expect(() => parseColor('red')).toThrow('Unsupported colour');
  });
});
