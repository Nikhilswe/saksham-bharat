/**
 * @react-native/assets-registry (no longer shipped with React Native 0.88). react-native-svg's web
 * build imports it for bundled image assets, which Saksham doesn't use: icons are inline SVG.
 */
export function getAssetByID(): undefined {
  return undefined;
}
