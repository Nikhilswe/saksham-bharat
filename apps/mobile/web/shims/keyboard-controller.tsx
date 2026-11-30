/** react-native-keyboard-controller on the web: browsers handle the keyboard themselves. */
import { type PropsWithChildren } from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';

export function KeyboardProvider({ children }: PropsWithChildren) {
  return <>{children}</>;
}

export function KeyboardAwareScrollView({ children, ...props }: ScrollViewProps & { bottomOffset?: number }) {
  const { bottomOffset: _ignored, ...rest } = props as ScrollViewProps & { bottomOffset?: number };
  return <ScrollView {...rest}>{children}</ScrollView>;
}

export function KeyboardStickyView({ children, style }: ViewProps & { offset?: unknown }) {
  return <View style={style}>{children}</View>;
}
