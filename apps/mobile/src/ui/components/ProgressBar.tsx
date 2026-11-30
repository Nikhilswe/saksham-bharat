import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useTheme } from '../theme/ThemeProvider';

export interface ProgressBarProps {
  /** 0–1; values outside are clamped. */
  value: number;
  /** Spoken label, e.g. "Complaint progress". */
  accessibilityLabel: string;
  tone?: 'accent' | 'success';
  testID?: string;
}

export function clampProgress(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function ProgressBar({
  value,
  accessibilityLabel,
  tone = 'accent',
  testID,
}: ProgressBarProps) {
  const theme = useTheme();
  const v = clampProgress(value);
  const progress = useSharedValue(v);

  useEffect(() => {
    progress.set(withSpring(v, theme.motion.springs.gentle));
  }, [v, progress, theme.motion.springs.gentle]);

  const fill = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  const color = tone === 'success' ? theme.colors.status.success.fg : theme.colors.accent;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={[
        styles.track,
        { backgroundColor: theme.colors.divider, borderRadius: theme.radius.pill },
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          { backgroundColor: color, borderRadius: theme.radius.pill },
          fill,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, overflow: 'hidden' },
  fill: { height: 6 },
});
