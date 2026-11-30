import { palette as p } from './palette';

import type { BoxShadowValue } from 'react-native';

/**
 * Depth language (ADR 0005, 0009). A raised surface is lit from above:
 * - three outer shadows: `contact` (faint, where the surface meets the page),
 *   `key` (the main light's shadow, offset down) and `ambient` (soft, wide);
 * - two inner edges: a bright top rim and a soft shade along the bottom, which
 *   make the face read as convex rather than flat.
 * Pressing sinks a surface towards a lower level: the shadows tighten and it moves down.
 * Rendered with RN's multi-layer `boxShadow` (New Architecture).
 */
export interface ShadowLayer {
  offsetY: number;
  blurRadius: number;
  spreadDistance: number;
  opacity: number;
}

export interface ElevationLevel {
  contact: ShadowLayer;
  key: ShadowLayer;
  ambient: ShadowLayer;
  /** How far the surface sits "above" the page; drives the press sink offset. */
  lift: number;
}

export type ElevationName = 'flat' | 'low' | 'raised' | 'floating';

const none: ShadowLayer = { offsetY: 0, blurRadius: 0, spreadDistance: 0, opacity: 0 };

export const elevation: Record<ElevationName, ElevationLevel> = {
  flat: { contact: none, key: none, ambient: none, lift: 0 },
  low: {
    contact: { offsetY: 1, blurRadius: 4, spreadDistance: 0, opacity: 0.05 },
    key: { offsetY: 3, blurRadius: 8, spreadDistance: -1, opacity: 0.06 },
    ambient: { offsetY: 8, blurRadius: 16, spreadDistance: -4, opacity: 0.06 },
    lift: 1,
  },
  raised: {
    contact: { offsetY: 1, blurRadius: 4, spreadDistance: 0, opacity: 0.06 },
    key: { offsetY: 6, blurRadius: 12, spreadDistance: -2, opacity: 0.12 },
    ambient: { offsetY: 18, blurRadius: 36, spreadDistance: -8, opacity: 0.14 },
    lift: 2,
  },
  floating: {
    contact: { offsetY: 2, blurRadius: 6, spreadDistance: 0, opacity: 0.06 },
    key: { offsetY: 10, blurRadius: 20, spreadDistance: -4, opacity: 0.14 },
    ambient: { offsetY: 28, blurRadius: 56, spreadDistance: -12, opacity: 0.2 },
    lift: 3,
  },
};

/** Shadow colour per scheme. */
export const shadowColor = { light: p.ink900, dark: '#000000' } as const;
/** Dark surfaces need stronger shadows to separate from a dark background. */
// Kept modest: stronger values read as a hard dark outline rather than depth.
export const shadowOpacityScale = { light: 1, dark: 1.6 } as const;

/** Inner edge colours, from the theme (`colors.rimLight`, `colors.innerShade`). */
export interface DepthEdges {
  rimLight: string;
  innerShade: string;
}

// Declared before the worklets that use it: worklets capture their closure when created,
// so a later declaration would be undefined on the UI thread.
// `withAlpha` is not a worklet; this copy runs on the UI thread during press animations.
function withAlphaWorklet(hex: string, alpha: number): string {
  'worklet';
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Linear blend between two levels (`t` = 0 → `from`, 1 → `to`). Runs on the UI thread. */
export function mixLevels(
  from: ElevationLevel,
  to: ElevationLevel,
  t: number,
): ElevationLevel {
  'worklet';
  const mix = (a: ShadowLayer, b: ShadowLayer): ShadowLayer => ({
    offsetY: a.offsetY + (b.offsetY - a.offsetY) * t,
    blurRadius: a.blurRadius + (b.blurRadius - a.blurRadius) * t,
    spreadDistance: a.spreadDistance + (b.spreadDistance - a.spreadDistance) * t,
    opacity: a.opacity + (b.opacity - a.opacity) * t,
  });
  return {
    contact: mix(from.contact, to.contact),
    key: mix(from.key, to.key),
    ambient: mix(from.ambient, to.ambient),
    lift: from.lift + (to.lift - from.lift) * t,
  };
}

/** Outer shadows for a level (animated on press). */
export function toBoxShadow(
  level: ElevationLevel,
  scheme: 'light' | 'dark',
): BoxShadowValue[] {
  'worklet';
  const color = shadowColor[scheme];
  const k = shadowOpacityScale[scheme];
  const layer = (l: ShadowLayer): BoxShadowValue => ({
    offsetX: 0,
    offsetY: l.offsetY,
    blurRadius: l.blurRadius,
    spreadDistance: l.spreadDistance,
    color: withAlphaWorklet(color, Math.min(1, l.opacity * k)),
  });
  return [layer(level.ambient), layer(level.key), layer(level.contact)];
}

/**
 * Inner edges for a surface's face: a lit top rim and a shade inside the bottom edge.
 * Drawn by `DepthFace` above the surface fill and below its content.
 */
export function toInnerEdges(edges: DepthEdges): BoxShadowValue[] {
  return [
    { offsetX: 0, offsetY: 1.5, blurRadius: 0, color: edges.rimLight, inset: true },
    { offsetX: 0, offsetY: -2, blurRadius: 10, color: edges.innerShade, inset: true },
  ];
}
