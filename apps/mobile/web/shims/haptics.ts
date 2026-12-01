/** react-native-haptic-feedback on the web: a short vibration where the browser supports it. */
export function trigger(): void {
  if ('vibrate' in navigator) navigator.vibrate(10);
}
export default { trigger };
