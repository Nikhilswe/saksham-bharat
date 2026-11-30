import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

export interface StepProgressProps {
  /** 1-based current step. */
  current: number;
  total: number;
  /** Spoken, e.g. "Step 2 of 5". */
  accessibilityLabel: string;
  testID?: string;
}

const BAR = 6;

/** Segmented progress for multi-step flows: done and current segments are filled. */
export function StepProgress({
  current,
  total,
  accessibilityLabel,
  testID,
}: StepProgressProps) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 1, max: total, now: current }}
      style={[styles.row, { gap: theme.spacing.xs }]}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={[
            styles.segment,
            {
              borderRadius: theme.radius.pill,
              backgroundColor: i < current ? theme.colors.accent : theme.colors.divider,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  segment: { flex: 1, height: BAR },
});
