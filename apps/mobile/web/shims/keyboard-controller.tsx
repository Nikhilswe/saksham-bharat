/** react-native-keyboard-controller on the web: browsers handle the on-screen keyboard themselves. */
import { type PropsWithChildren } from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';

export function KeyboardProvider({ children }: PropsWithChildren) {
  return <>{children}</>;
}

export function KeyboardAwareScrollView(
  props: ScrollViewProps & { bottomOffset?: number },
) {
  const rest = { ...props };
  delete rest.bottomOffset; // native-only
  return <ScrollView {...rest} />;
}

export function KeyboardStickyView({
  children,
  style,
}: ViewProps & { offset?: unknown }) {
  return <View style={style}>{children}</View>;
}
