/** react-native-video on the web: a native <video> element with the props Saksham uses. */
import { createElement } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

interface Props {
  source: { uri: string };
  style?: StyleProp<ViewStyle>;
  paused?: boolean;
  muted?: boolean;
  repeat?: boolean;
  controls?: boolean;
  resizeMode?: 'contain' | 'cover' | 'stretch';
  testID?: string;
}

export default function Video({
  source,
  style,
  paused = true,
  muted,
  repeat,
  controls = true,
  resizeMode = 'contain',
  testID,
}: Props) {
  return (
    <View style={style} testID={testID}>
      {createElement('video', {
        src: source.uri,
        autoPlay: !paused,
        muted,
        loop: repeat,
        controls,
        playsInline: true,
        style: {
          width: '100%',
          height: '100%',
          objectFit: resizeMode === 'stretch' ? 'fill' : resizeMode,
          background: '#000',
        },
      })}
    </View>
  );
}
