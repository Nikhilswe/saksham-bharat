/** react-native-haptic-feedback on the web: a short vibration where the browser supports it. */
export function trigger(): void {
  try {
    navigator.vibrate?.(10);
  } catch {
    // not supported: silent
  }
}
export default { trigger };
