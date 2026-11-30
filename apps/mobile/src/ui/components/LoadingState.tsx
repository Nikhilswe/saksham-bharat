import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Text } from './Text';

export interface LoadingStateProps {
  /** Announced to screen readers and shown under the spinner. */
  label: string;
  message?: string;
  testID?: string;
}

/** Centered spinner with a label, for whole-screen or whole-section loading. */
export function LoadingState({ label, message, testID }: LoadingStateProps) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      accessibilityState={{ busy: true }}
      style={[styles.root, { gap: theme.spacing.md, padding: theme.spacing.xxl }]}
    >
      <ActivityIndicator color={theme.colors.accentText} size="large" />
      <Text variant="headline" align="center">
        {label}
      </Text>
      {message ? (
        <Text variant="callout" tone="secondary" align="center">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
});
