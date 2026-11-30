import {
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { triggerHaptic, type HapticKind } from '@lib/haptics';

import { useTheme } from '../theme/ThemeProvider';
import { mixLevels, toBoxShadow, type ElevationName } from '../theme/tokens/elevation';

import { useReducedMotion } from './useReducedMotion';

import type { ReactNode } from 'react';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableSurfaceProps extends Omit<
  PressableProps,
  'style' | 'children'
> {
  /** Resting elevation. On press the surface sinks towards `pressedElevation`. */
  elevation?: ElevationName;
  pressedElevation?: ElevationName;
  /** Haptic fired on press; `false` for none. Suppressed under Reduce Motion (ADR 0005). */
  haptic?: HapticKind | false;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * The shared "3D" press behaviour: on a spring, the surface sinks (moves down by its
 * lost lift), scales to 0.97 and its shadows tighten towards the pressed level.
 * Under Reduce Motion it uses an instant opacity change instead, with no haptic.
 */
export function PressableSurface({
  elevation = 'raised',
  pressedElevation = 'low',
  haptic = false,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  style,
  children,
  ...rest
}: PressableSurfaceProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const restLevel = theme.elevation[elevation];
  const sunkLevel = theme.elevation[pressedElevation];
  const { scheme } = theme;
  // Pressing pushes the surface down by the height it loses.
  const sink = restLevel.lift - sunkLevel.lift;
  const scale = theme.motion.pressScale;

  const animatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return {
        opacity: 1 - pressed.get() * 0.25,
        boxShadow: toBoxShadow(restLevel, scheme),
      };
    }
    return {
      transform: [
        { translateY: sink * pressed.get() },
        { scale: 1 - (1 - scale) * pressed.get() },
      ],
      boxShadow: toBoxShadow(mixLevels(restLevel, sunkLevel, pressed.get()), scheme),
    };
  });

  const animateTo = (value: number) => {
    pressed.set(reduceMotion ? value : withSpring(value, theme.motion.springs.press));
  };

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPressIn={e => {
        animateTo(1);
        onPressIn?.(e);
      }}
      onPressOut={e => {
        animateTo(0);
        onPressOut?.(e);
      }}
      onPress={e => {
        if (haptic && !reduceMotion) triggerHaptic(haptic);
        onPress?.(e);
      }}
      style={[style, animatedStyle]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
