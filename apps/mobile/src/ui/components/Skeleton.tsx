import { useEffect } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';

import { useReducedMotion } from '../motion/useReducedMotion';
import { useTheme } from '../theme/ThemeProvider';

import type { Radius } from '../theme/tokens/scale';
import type { DimensionValue } from 'react-native';

export interface SkeletonProps {
  width?: DimensionValue;
  height: number;
  radius?: Radius;
  testID?: string;
}

/**
 * Loading placeholder that pulses gently, and stays static under Reduce Motion.
 * It is hidden from screen readers, so the loading container announces the state instead.
 */
export function Skeleton({
  width = '100%',
  height,
  radius = 'md',
  testID,
}: SkeletonProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    pulse.set(
      withRepeat(
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      ),
    );
    return () => {
      cancelAnimation(pulse);
    };
  }, [pulse, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: 1 - pulse.get() * 0.45 }));

  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius: theme.radius[radius],
          backgroundColor: theme.colors.skeleton,
        },
        style,
      ]}
    />
  );
}
