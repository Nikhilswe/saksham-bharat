import { trigger } from 'react-native-haptic-feedback';

export type HapticKind =
  | 'impactLight'
  | 'impactMedium'
  | 'selection'
  | 'notificationSuccess'
  | 'notificationError';

/**
 * Fires a haptic. Callers decide *whether* to fire: ADR 0005 turns haptics off
 * along with motion when Reduce Motion is on. Respects the OS haptics setting.
 */
export function triggerHaptic(kind: HapticKind = 'impactLight'): void {
  trigger(kind, { enableVibrateFallback: false, ignoreAndroidSystemSettings: false });
}
