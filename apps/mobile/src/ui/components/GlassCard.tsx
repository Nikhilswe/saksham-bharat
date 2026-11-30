import { BlurView } from '@react-native-community/blur';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableSurface, type PressableSurfaceProps } from '../motion/PressableSurface';
import { useTheme } from '../theme/ThemeProvider';
import { toBoxShadow, type ElevationName } from '../theme/tokens/elevation';

import { DepthFace } from './DepthFace';

import type { Radius, Spacing } from '../theme/tokens/scale';
import type { ReactNode } from 'react';

export interface GlassCardProps {
  elevation?: ElevationName;
  radius?: Radius;
  padding?: Spacing;
  /** Makes the whole card pressable with the 3D press behaviour. */
  onPress?: PressableSurfaceProps['onPress'];
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * A frosted, raised surface: outer shadows on the outer view, a lit face (DepthFace)
 * inside. iOS uses a native blur with a theme tint. Android, and iOS with
 * Reduce Transparency on, use an opaque fallback tuned to pass contrast on its own.
 * The shadow sits on the outer view and the clipping on the inner one, so corners
 * clip without cutting off the shadow.
 */
export function GlassCard({
  elevation = 'raised',
  radius = 'xxl',
  padding = 'xl',
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
  children,
}: GlassCardProps) {
  const theme = useTheme();
  const r = theme.radius[radius];
  const useBlur = Platform.OS === 'ios';

  const inner = (
    <View
      style={[
        styles.clip,
        {
          borderRadius: r,
          borderColor: theme.colors.glassBorder,
          backgroundColor: useBlur ? undefined : theme.colors.glassFallback,
          padding: theme.spacing[padding],
        },
      ]}
    >
      {useBlur && (
        <>
          {/* Layer order: blur, then theme tint, then content. */}
          <BlurView
            style={StyleSheet.absoluteFill}
            blurType={theme.glass.blurType}
            blurAmount={theme.glass.blurAmount}
            reducedTransparencyFallbackColor={theme.colors.surface}
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.glassTint }]}
          />
        </>
      )}
      <DepthFace radius={r} />
      {children}
    </View>
  );

  if (onPress) {
    return (
      <PressableSurface
        elevation={elevation}
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        testID={testID}
        style={[{ borderRadius: r }, style]}
      >
        {inner}
      </PressableSurface>
    );
  }

  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          borderRadius: r,
          boxShadow: toBoxShadow(theme.elevation[elevation], theme.scheme),
        },
        style,
      ]}
    >
      {inner}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
