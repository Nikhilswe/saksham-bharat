import { StyleSheet, View } from 'react-native';

import { PressableSurface } from '../motion/PressableSurface';
import { useTheme } from '../theme/ThemeProvider';
import { toBoxShadow, toInnerEdges } from '../theme/tokens/elevation';

import { DepthFace } from './DepthFace';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

import type { TileTone } from '../theme/tokens/colors';

export interface TileProps {
  tone: TileTone;
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  accessibilityHint?: string;
  testID?: string;
}

const BADGE = 44;

/**
 * Category tile: a calm pastel (light) or muted deep tone (dark), raised with a lit face,
 * and an embossed badge behind its icon. A tap sinks it towards the page (ADR 0009).
 */
export function Tile({
  tone,
  icon,
  title,
  subtitle,
  onPress,
  accessibilityHint,
  testID,
}: TileProps) {
  const theme = useTheme();
  const t = theme.colors.tile[tone];
  const radius = theme.radius.xl;
  const label = [title, subtitle].filter(Boolean).join(', ');

  const content = (
    <>
      <DepthFace radius={radius} />
      <View style={{ gap: theme.spacing.md }}>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: theme.colors.tileBadge,
              boxShadow: [
                ...toBoxShadow(theme.elevation.low, theme.scheme),
                ...toInnerEdges(theme.colors),
              ],
            },
          ]}
        >
          <Icon name={icon} color={t.fg} size={24} />
        </View>
        <View style={{ gap: theme.spacing.xxs }}>
          <Text variant="headline" color={t.fg} numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="footnote" color={t.fgSecondary} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </>
  );
  const boxStyle = [
    styles.tile,
    { backgroundColor: t.bg, borderRadius: radius, padding: theme.spacing.lg },
  ];

  if (!onPress) {
    return (
      <View
        testID={testID}
        style={[
          ...boxStyle,
          { boxShadow: toBoxShadow(theme.elevation.raised, theme.scheme) },
        ]}
        accessible
        accessibilityLabel={label}
      >
        {content}
      </View>
    );
  }
  return (
    <PressableSurface
      testID={testID}
      onPress={onPress}
      elevation="raised"
      pressedElevation="low"
      haptic="selection"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={boxStyle}
    >
      {content}
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  tile: { minHeight: 124, justifyContent: 'flex-end' },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
