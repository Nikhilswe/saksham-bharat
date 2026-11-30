import Animated, {
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useReducedMotion } from '../motion/useReducedMotion';
import { useTheme } from '../theme/ThemeProvider';

import { GlassCard, type GlassCardProps } from './GlassCard';

import type { ReactNode } from 'react';

export type TiltCardProps = Omit<GlassCardProps, 'onPress'> & { children: ReactNode };

/**
 * Hero card with a slight parallax tilt that follows device motion. Under Reduce
 * Motion it renders a plain card and never subscribes to the sensor.
 */
export function TiltCard(props: TiltCardProps) {
  const reduceMotion = useReducedMotion();
  return reduceMotion ? (
    <GlassCard elevation="floating" radius="hero" {...props} />
  ) : (
    <MotionTilt {...props} />
  );
}

const RAD_TO_DEG = 180 / Math.PI;

function MotionTilt({ children, ...card }: TiltCardProps) {
  const theme = useTheme();
  const max = theme.layout.maxTiltDeg;
  const spring = theme.motion.springs.gentle;
  const rotation = useAnimatedSensor(SensorType.ROTATION, { interval: 'auto' });
  // Tilt is relative to how the phone was held when the card appeared.
  const origin = useSharedValue<{ pitch: number; roll: number } | null>(null);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);

  useAnimatedReaction(
    () => rotation.sensor.get(),
    ({ pitch, roll }) => {
      const start = origin.get() ?? { pitch, roll };
      if (!origin.get()) origin.set(start);
      const clamp = (deg: number) => Math.max(-max, Math.min(max, deg));
      tiltX.set(withSpring(clamp((pitch - start.pitch) * RAD_TO_DEG * 0.25), spring));
      tiltY.set(withSpring(clamp(-(roll - start.roll) * RAD_TO_DEG * 0.25), spring));
    },
  );

  const style = useAnimatedStyle(() => ({
    transform: [
      { perspective: 800 },
      { rotateX: `${tiltX.get()}deg` },
      { rotateY: `${tiltY.get()}deg` },
    ],
  }));

  return (
    <Animated.View style={style}>
      <GlassCard elevation="floating" radius="hero" {...card}>
        {children}
      </GlassCard>
    </Animated.View>
  );
}
