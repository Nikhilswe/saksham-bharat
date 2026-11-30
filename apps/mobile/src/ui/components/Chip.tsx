import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

import type { StatusTone } from '../theme/tokens/colors';

export type ChipTone = 'neutral' | 'accent' | StatusTone;

export interface ChipProps {
  label: string;
  tone?: ChipTone;
  icon?: IconName;
  /** Makes the chip a toggle (e.g. a filter). */
  onPress?: () => void;
  selected?: boolean;
  testID?: string;
}

const CHIP_HEIGHT = 32;

export function Chip({
  label,
  tone = 'neutral',
  icon,
  onPress,
  selected,
  testID,
}: ChipProps) {
  const theme = useTheme();
  const { colors } = theme;
  const toneColors =
    tone === 'neutral'
      ? { bg: colors.divider, fg: colors.textPrimary }
      : tone === 'accent'
        ? colors.accentSubtle
        : colors.status[tone];
  const bg = selected ? colors.navActive : toneColors.bg;
  const fg = selected ? colors.textPrimary : toneColors.fg;

  const body = (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: bg,
          borderRadius: theme.radius.pill,
          paddingHorizontal: theme.spacing.md,
          gap: theme.spacing.xs,
        },
      ]}
    >
      {icon && <Icon name={icon} color={fg} size={14} />}
      <Text variant="caption" color={fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={label}>
        {body}
      </View>
    );
  }

  // The visual chip is 32pt tall; hitSlop extends the touch target to 44pt.
  const slop = (theme.layout.minTouchTarget - CHIP_HEIGHT) / 2;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      hitSlop={{ top: slop, bottom: slop }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: CHIP_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
});
