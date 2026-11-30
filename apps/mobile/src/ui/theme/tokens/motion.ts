import { ReduceMotion, type WithSpringConfig } from 'react-native-reanimated';

/**
 * Motion (ADR 0005). Springs settle within about 200–300 ms. Every animation passes
 * `ReduceMotion.System`, so Reanimated jumps to the end value when the OS setting is on.
 */
export const duration = { fast: 200, base: 250, slow: 300 } as const;

export const springs = {
  /** Press-in / press-out on tappable surfaces. */
  press: { damping: 18, stiffness: 320, mass: 0.6, reduceMotion: ReduceMotion.System },
  /** Gentle settle for layout and tilt. */
  gentle: { damping: 20, stiffness: 180, mass: 0.8, reduceMotion: ReduceMotion.System },
} as const satisfies Record<string, WithSpringConfig>;

export const pressScale = 0.97;
