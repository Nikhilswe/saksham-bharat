import { useReducedMotion as useReanimatedReducedMotion } from 'react-native-reanimated';

/**
 * True when the OS "Reduce Motion" setting is on. The single source for every
 * motion and haptic decision in the design system (ADR 0005); also a seam for tests.
 */
export function useReducedMotion(): boolean {
  return useReanimatedReducedMotion();
}
