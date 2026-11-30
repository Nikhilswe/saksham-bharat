import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { toInnerEdges } from '../theme/tokens/elevation';

export interface DepthFaceProps {
  radius: number;
  /** Tile faces are coloured, so they get the sheen; glass already carries its own tint. */
  sheen?: boolean;
}

/**
 * The lit face of a raised surface (ADR 0009): a top-lit sheen gradient, a bright top
 * rim and a soft shade inside the bottom edge. Render it as the first child of the
 * surface, so it paints above the fill and below the content and never dims text.
 */
export function DepthFace({ radius, sheen = true }: DepthFaceProps) {
  const { colors } = useTheme();
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        StyleSheet.absoluteFill,
        styles.clip,
        {
          borderRadius: radius,
          boxShadow: toInnerEdges(colors),
          backgroundImage: sheen ? colors.sheen.gradient : undefined,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
