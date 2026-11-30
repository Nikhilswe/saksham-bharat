import { palette as p, withAlpha } from './palette';

export type TileTone = 'sage' | 'sky' | 'lavender' | 'peach';
export type StatusTone = 'info' | 'progress' | 'success' | 'warning' | 'danger';

export interface ToneColors {
  /** Fill. */
  bg: string;
  /** Text and icons drawn on `bg`. */
  fg: string;
}

export interface ColorTokens {
  background: string;
  surface: string;
  surfaceRaised: string;
  /** Card fill when a blur is behind it (iOS). */
  glassTint: string;
  /** Card fill when there is no blur (Android, Reduce Transparency). Must pass contrast alone. */
  glassFallback: string;
  glassBorder: string;
  /** Depth (ADR 0009): lit top rim, shade inside the bottom edge, and a top-lit sheen. */
  rimLight: string;
  innerShade: string;
  /** Sheen colour at the top edge (used to contrast-test text under it) and its gradient. */
  sheen: { top: string; gradient: string };
  /** Raised badge behind a tile's icon. */
  tileBadge: string;

  textPrimary: string;
  textSecondary: string;
  textDisabled: string;
  textOnAccent: string;
  /** Accent-coloured text (links, emphasis). Not the fill colour, which fails AA as text. */
  accentText: string;

  accent: string;
  accentPressed: string;
  /** Tinted accent for chips and the current-step glow. */
  accentSubtle: ToneColors;
  /** Input outlines. */
  border: string;
  /** Near-invisible outline for pressable surfaces; depth comes from light, not lines. */
  hairline: string;
  divider: string;
  focusRing: string;
  scrim: string;
  skeleton: string;
  skeletonHighlight: string;

  navActive: string;

  tile: Record<TileTone, ToneColors & { fgSecondary: string }>;
  status: Record<StatusTone, ToneColors>;
}

function sheen(top: string, fadeAtPercent: number) {
  return {
    top,
    gradient: `linear-gradient(180deg, ${top} 0%, rgba(255, 255, 255, 0) ${fadeAtPercent}%)`,
  };
}

export const lightColors: ColorTokens = {
  background: p.mist50,
  surface: p.white,
  surfaceRaised: p.white,
  glassTint: withAlpha(p.white, 0.72),
  glassFallback: withAlpha(p.white, 0.94),
  glassBorder: withAlpha(p.ink900, 0.06),
  rimLight: withAlpha(p.white, 0.95),
  innerShade: withAlpha(p.ink900, 0.035),
  sheen: sheen(withAlpha(p.white, 0.55), 55),
  tileBadge: withAlpha(p.white, 0.6),

  textPrimary: p.ink900,
  textSecondary: p.ink600,
  textDisabled: p.ink500,
  textOnAccent: p.ink900,
  accentText: p.accent700,

  accent: p.accent500,
  // Lighter on press, so the dark ink label keeps its contrast (a darker teal drops to 4.1:1).
  accentPressed: p.accent400,
  accentSubtle: { bg: p.accent100, fg: p.accent700 },
  border: p.mist200,
  hairline: withAlpha(p.ink900, 0.06),
  divider: p.mist100,
  focusRing: p.accent700,
  scrim: withAlpha(p.ink900, 0.4),
  skeleton: p.mist100,
  skeletonHighlight: p.mist50,

  navActive: p.sky300,

  tile: {
    sage: { bg: p.sage300, fg: p.ink900, fgSecondary: p.ink700 },
    sky: { bg: p.sky300, fg: p.ink900, fgSecondary: p.ink700 },
    lavender: { bg: p.lavender300, fg: p.ink900, fgSecondary: p.ink700 },
    peach: { bg: p.peach300, fg: p.ink900, fgSecondary: p.ink700 },
  },
  status: {
    info: { bg: p.info100, fg: p.info800 },
    progress: { bg: p.progress100, fg: p.progress800 },
    success: { bg: p.success100, fg: p.success800 },
    warning: { bg: p.warning100, fg: p.warning800 },
    danger: { bg: p.danger100, fg: p.danger800 },
  },
};

export const darkColors: ColorTokens = {
  background: p.night950,
  surface: p.night900,
  surfaceRaised: p.night800,
  glassTint: withAlpha(p.night900, 0.72),
  glassFallback: withAlpha(p.night900, 0.96),
  glassBorder: withAlpha(p.white, 0.07),
  rimLight: withAlpha(p.white, 0.16),
  innerShade: withAlpha('#000000', 0.18),
  sheen: sheen(withAlpha(p.white, 0.1), 60),
  tileBadge: withAlpha(p.white, 0.1),

  textPrimary: p.fog50,
  textSecondary: p.fog300,
  textDisabled: p.fog400,
  textOnAccent: p.ink900,
  accentText: p.accent300,

  accent: p.accent500,
  accentPressed: p.accent300,
  accentSubtle: { bg: p.accent900, fg: p.accent300 },
  border: p.night700,
  hairline: withAlpha(p.white, 0.07),
  divider: p.night800,
  focusRing: p.accent300,
  scrim: withAlpha(p.night950, 0.6),
  skeleton: p.night800,
  skeletonHighlight: p.night700,

  navActive: p.sky800,

  tile: {
    sage: { bg: p.sage800, fg: p.fog50, fgSecondary: p.fog200 },
    sky: { bg: p.sky800, fg: p.fog50, fgSecondary: p.fog200 },
    lavender: { bg: p.lavender800, fg: p.fog50, fgSecondary: p.fog200 },
    peach: { bg: p.peach800, fg: p.fog50, fgSecondary: p.fog200 },
  },
  status: {
    info: { bg: p.info900, fg: p.sky300 },
    progress: { bg: p.progress900, fg: p.peach300 },
    success: { bg: p.success900, fg: p.sage300 },
    warning: { bg: p.warning900, fg: p.warning300 },
    danger: { bg: p.danger900, fg: p.danger300 },
  },
};
