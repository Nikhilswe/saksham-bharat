import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { GlassCard } from './GlassCard';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

import type { ElevationName } from '../theme/tokens/elevation';
import type { Spacing } from '../theme/tokens/scale';
import type { ReactNode } from 'react';

export interface SectionProps {
  /** Section heading, announced as a header. */
  title?: string;
  subtitle?: string;
  icon?: IconName;
  /** Optional text action at the right of the header ("See all", "Edit"). */
  actionLabel?: string;
  onAction?: () => void;
  /** `card` (default) sits on a raised glass card; `plain` has no surface. */
  variant?: 'card' | 'plain';
  elevation?: ElevationName;
  padding?: Spacing;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * A clearly bounded block of a screen: optional header (title, subtitle, action) above
 * its content, on a card. Screens are composed from Sections so every part has an edge.
 */
export function Section({
  title,
  subtitle,
  icon,
  actionLabel,
  onAction,
  variant = 'card',
  elevation = 'low',
  padding = 'lg',
  testID,
  style,
  children,
}: SectionProps) {
  const theme = useTheme();
  const header = title ? (
    <View style={[styles.header, { gap: theme.spacing.sm }]}>
      {icon ? <Icon name={icon} color={theme.colors.accentText} size={20} /> : null}
      <View style={[styles.grow, { gap: theme.spacing.xxs }]}>
        <Text variant="headline" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={theme.spacing.md}
          style={[styles.action, { minHeight: theme.layout.minTouchTarget }]}
        >
          <Text variant="callout" tone="accent">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  if (variant === 'plain') {
    return (
      <View testID={testID} style={[{ gap: theme.spacing.md }, style]}>
        {header}
        {children}
      </View>
    );
  }
  return (
    <GlassCard
      testID={testID}
      elevation={elevation}
      radius="xl"
      padding={padding}
      style={style}
    >
      <View style={{ gap: theme.spacing.md }}>
        {header}
        {children}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  action: { justifyContent: 'center' },
});
