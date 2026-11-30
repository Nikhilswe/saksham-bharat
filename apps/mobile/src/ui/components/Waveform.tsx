import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

export interface WaveformProps {
  /** Recent loudness samples, 0–1, oldest first. */
  levels: readonly number[];
  bars?: number;
  height?: number;
  /** Accent while listening; muted when paused or stopped. */
  active?: boolean;
  testID?: string;
}

const BAR_WIDTH = 4;
const MIN_BAR = 0.06;

/**
 * Live microphone waveform. Bars come straight from metering (no animation), so it
 * needs nothing extra under Reduce Motion. Decorative: the screen announces the state.
 */
export function Waveform({
  levels,
  bars = 40,
  height = 96,
  active = true,
  testID,
}: WaveformProps) {
  const theme = useTheme();
  const padded = [
    ...Array.from({ length: Math.max(0, bars - levels.length) }, () => 0),
    ...levels.slice(-bars),
  ];
  const color = active ? theme.colors.accent : theme.colors.textDisabled;
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.row, { height, gap: theme.spacing.xxs }]}
    >
      {padded.map((level, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            {
              height: Math.max(MIN_BAR, level) * height,
              backgroundColor: color,
              borderRadius: theme.radius.pill,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  bar: { width: BAR_WIDTH },
});
