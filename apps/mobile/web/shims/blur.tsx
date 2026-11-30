/**
 * @react-native-community/blur on the web: the same frosted "glass" with CSS backdrop-filter, so
 * surfaces look as they do on iOS and Android.
 */
import { View, type ViewProps } from 'react-native';

type Props = ViewProps & { blurAmount?: number; blurType?: string; reducedTransparencyFallbackColor?: string };

export function BlurView({ blurAmount = 20, blurType: _type, reducedTransparencyFallbackColor: _fallback, style, ...rest }: Props) {
  const blur = `blur(${Math.round(blurAmount)}px) saturate(160%)`;
  return <View {...rest} style={[style, { backdropFilter: blur, WebkitBackdropFilter: blur } as object]} />;
}
export default BlurView;
