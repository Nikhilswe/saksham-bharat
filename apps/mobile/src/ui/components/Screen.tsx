import {
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';

import type { ReactElement, ReactNode } from 'react';

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  /** Scrolls the focused input above the keyboard (forms). Implies `scroll`. */
  keyboardAware?: boolean;
  /** Fixed above the scrolling content (ScreenHeader, StepProgress). */
  header?: ReactNode;
  /** Fixed at the bottom, above the safe area: the screen's primary action. */
  footer?: ReactNode;
  /**
   * Inside an iOS page sheet the status bar isn't above the content, so the top
   * safe-area inset would leave a gap; sheets pass `false`.
   */
  topInset?: boolean;
  /** Clears the floating tab bar. */
  withNavBar?: boolean;
  /** Extra bottom space. */
  bottomInset?: number;
  refreshControl?: ReactElement<RefreshControlProps>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Screen root: fixed solid themed background, safe areas, the gutter and the section
 * gap. Optional fixed header and footer keep the title and primary action in place.
 */
export function Screen({
  children,
  scroll = false,
  keyboardAware = false,
  header,
  footer,
  topInset = true,
  withNavBar = false,
  bottomInset = 0,
  refreshControl,
  contentStyle,
  testID,
}: ScreenProps) {
  const theme = useTheme();
  const safe = useSafeAreaInsets();
  const insets = topInset ? safe : { ...safe, top: 0 };
  const gutter = theme.layout.gutter;
  const navSpace = withNavBar ? theme.layout.navBarHeight + theme.spacing.xl : 0;
  const bottom =
    (footer ? theme.spacing.lg : insets.bottom + theme.spacing.lg) +
    navSpace +
    bottomInset;
  const padding = {
    paddingTop: header ? theme.spacing.md : insets.top + theme.spacing.lg,
    paddingBottom: bottom,
    paddingHorizontal: gutter,
    gap: theme.spacing.lg,
  };

  const body = keyboardAware ? (
    <KeyboardAwareScrollView
      contentContainerStyle={[padding, contentStyle]}
      keyboardShouldPersistTaps="handled"
      bottomOffset={theme.spacing.xl}
    >
      {children}
    </KeyboardAwareScrollView>
  ) : scroll ? (
    <ScrollView
      contentContainerStyle={[padding, contentStyle]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.root, padding, contentStyle]}>{children}</View>
  );

  return (
    <View
      testID={testID}
      style={[styles.root, { backgroundColor: theme.colors.background }]}
    >
      <StatusBar barStyle={theme.scheme === 'dark' ? 'light-content' : 'dark-content'} />
      {header ? (
        <View
          style={{
            paddingTop: insets.top + theme.spacing.sm,
            paddingHorizontal: gutter,
            paddingBottom: theme.spacing.sm,
            gap: theme.spacing.md,
          }}
        >
          {header}
        </View>
      ) : null}
      {body}
      {footer ? (
        // On forms the primary action rides above the keyboard, so it's never hidden.
        // When the keyboard is open the home-indicator inset isn't needed.
        <KeyboardStickyView
          enabled={keyboardAware}
          offset={{ closed: 0, opened: insets.bottom }}
        >
          <View
            style={[
              styles.footer,
              {
                paddingHorizontal: gutter,
                paddingTop: theme.spacing.md,
                paddingBottom: insets.bottom + theme.spacing.md,
                gap: theme.spacing.sm,
                backgroundColor: theme.colors.background,
                borderTopColor: theme.colors.hairline,
              },
            ]}
          >
            {footer}
          </View>
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
});
