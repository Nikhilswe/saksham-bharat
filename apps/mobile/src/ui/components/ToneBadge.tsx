import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { toInnerEdges } from '../theme/tokens/elevation';

import { Icon, type IconName } from './Icon';

import type { TileTone } from '../theme/tokens/colors';

export interface ToneBadgeProps {
  tone: TileTone | 'accent' | 'neutral';
  icon: IconName;
  size?: number;
}

/** A rounded icon badge on a tile tone (category icons in lists and headers). Decorative. */
export function ToneBadge({ tone, icon, size = 44 }: ToneBadgeProps) {
  const theme = useTheme();
  const colors =
    tone === 'accent'
      ? theme.colors.accentSubtle
      : tone === 'neutral'
        ? { bg: theme.colors.divider, fg: theme.colors.textPrimary }
        : theme.colors.tile[tone];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: theme.radius.md,
          backgroundColor: colors.bg,
          boxShadow: toInnerEdges(theme.colors),
        },
      ]}
    >
      <Icon name={icon} color={colors.fg} size={Math.round(size * 0.5)} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center' },
});
