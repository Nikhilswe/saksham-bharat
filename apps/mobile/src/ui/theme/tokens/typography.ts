import type { TextStyle } from 'react-native';

/**
 * Typography (ADR 0005, 0007). Fonts are registered by PostScript name, so the same
 * `fontFamily` works on iOS and Android. React Native does not synthesise weights for
 * custom fonts, so each weight is its own family.
 */
export type Script = 'latin' | 'devanagari';
export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold';

export const fontFamilies: Record<Script, Record<FontWeight, string>> = {
  latin: {
    regular: 'Inter-Regular',
    medium: 'Inter-Medium',
    semibold: 'Inter-SemiBold',
    bold: 'Inter-Bold',
  },
  devanagari: {
    regular: 'NotoSansDevanagari-Regular',
    medium: 'NotoSansDevanagari-Medium',
    semibold: 'NotoSansDevanagari-SemiBold',
    bold: 'NotoSansDevanagari-Bold',
  },
};

export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  weight: FontWeight;
  letterSpacing?: number;
  /** Cap for dynamic type so layouts stay usable at the largest sizes. */
  maxFontSizeMultiplier: number;
}

export type TypeVariant =
  | 'display'
  | 'title1'
  | 'title2'
  | 'headline'
  | 'body'
  | 'callout'
  | 'footnote'
  | 'caption'
  | 'label'
  | 'button';

export const typeScale: Record<TypeVariant, TypeStyle> = {
  display: {
    fontSize: 30,
    lineHeight: 36,
    weight: 'bold',
    letterSpacing: -0.6,
    maxFontSizeMultiplier: 1.4,
  },
  title1: {
    fontSize: 22,
    lineHeight: 28,
    weight: 'bold',
    letterSpacing: -0.2,
    maxFontSizeMultiplier: 1.6,
  },
  title2: { fontSize: 19, lineHeight: 25, weight: 'bold', maxFontSizeMultiplier: 1.6 },
  headline: {
    fontSize: 17,
    lineHeight: 22,
    weight: 'semibold',
    maxFontSizeMultiplier: 1.8,
  },
  body: { fontSize: 15, lineHeight: 22, weight: 'regular', maxFontSizeMultiplier: 2 },
  callout: { fontSize: 14, lineHeight: 20, weight: 'regular', maxFontSizeMultiplier: 2 },
  footnote: { fontSize: 13, lineHeight: 18, weight: 'regular', maxFontSizeMultiplier: 2 },
  caption: { fontSize: 12, lineHeight: 16, weight: 'medium', maxFontSizeMultiplier: 1.8 },
  label: { fontSize: 11, lineHeight: 14, weight: 'semibold', maxFontSizeMultiplier: 1.4 },
  button: {
    fontSize: 17,
    lineHeight: 22,
    weight: 'semibold',
    maxFontSizeMultiplier: 1.4,
  },
};

/**
 * Devanagari has taller ascenders and descenders. Same size, more line height,
 * so matras aren't clipped.
 */
const SCRIPT_LINE_HEIGHT_FACTOR: Record<Script, number> = { latin: 1, devanagari: 1.18 };

export function resolveTextStyle(variant: TypeVariant, script: Script): TextStyle {
  const t = typeScale[variant];
  return {
    fontFamily: fontFamilies[script][t.weight],
    fontSize: t.fontSize,
    lineHeight: Math.round(t.lineHeight * SCRIPT_LINE_HEIGHT_FACTOR[script]),
    letterSpacing: script === 'latin' ? t.letterSpacing : 0,
  };
}
