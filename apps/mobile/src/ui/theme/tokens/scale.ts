/** 4-pt spacing scale. */
export const spacing = {
  none: 0,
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

export const radius = {
  sm: 8,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 28,
  hero: 32,
  pill: 999,
} as const;

/** Layout constants with accessibility meaning. */
export const layout = {
  /** Minimum touch target (Apple HIG 44pt; Material 48dp is met by padding on Android). */
  minTouchTarget: 44,
  /** Horizontal screen gutter. */
  gutter: 20,
  navBarHeight: 68,
  /** Hero tilt amplitude in degrees. */
  maxTiltDeg: 4,
} as const;

export type Spacing = keyof typeof spacing;
export type Radius = keyof typeof radius;
