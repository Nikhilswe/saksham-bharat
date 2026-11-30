import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { ToneBadge } from './ToneBadge';

import type { TileTone } from '../theme/tokens/colors';
import type { ReactNode } from 'react';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconTone?: TileTone | 'accent' | 'neutral';
  /** Value shown at the trailing edge, e.g. "हिन्दी". */
  value?: string;
  /** A tappable row shows a chevron. */
  onPress?: () => void;
  /** A switch row; `onPress` is ignored. */
  switchValue?: boolean;
  onSwitchChange?: (value: boolean) => void;
  /** Extra trailing content (a Chip, a lock icon). */
  trailing?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * A settings/list row (Profile, consent, permissions). The whole row is the touch
 * target, ≥ 44 pt tall, with the title, subtitle and state read as one element.
 */
export function ListRow({
  title,
  subtitle,
  icon,
  iconTone = 'neutral',
  value,
  onPress,
  switchValue,
  onSwitchChange,
  trailing,
  destructive = false,
  disabled = false,
  accessibilityHint,
  testID,
}: ListRowProps) {
  const theme = useTheme();
  const { colors } = theme;
  const isSwitch = switchValue !== undefined && onSwitchChange !== undefined;
  const titleColor = disabled
    ? colors.textDisabled
    : destructive
      ? colors.status.danger.fg
      : colors.textPrimary;

  const body = (
    <>
      {icon ? (
        <ToneBadge tone={destructive ? 'neutral' : iconTone} icon={icon} size={36} />
      ) : null}
      <View style={[styles.text, { gap: theme.spacing.xxs }]}>
        <Text variant="body" color={titleColor}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone={disabled ? 'disabled' : 'secondary'}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="callout" tone="secondary" numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {isSwitch ? (
        <Switch
          value={switchValue}
          onValueChange={onSwitchChange}
          disabled={disabled}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor={colors.surface}
          ios_backgroundColor={colors.border}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : onPress ? (
        <Icon name="chevronRight" color={colors.textSecondary} size={20} />
      ) : null}
    </>
  );

  const rowStyle = [
    styles.row,
    // Long explanations read better with the badge and switch at the top.
    subtitle ? [styles.top, { paddingVertical: theme.spacing.xs }] : null,
    { minHeight: theme.layout.minTouchTarget + theme.spacing.md, gap: theme.spacing.md },
  ];
  const label = [title, subtitle, value].filter(Boolean).join(', ');

  if (isSwitch) {
    return (
      <Pressable
        testID={testID}
        disabled={disabled}
        onPress={() => {
          onSwitchChange(!switchValue);
        }}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ checked: switchValue, disabled }}
        style={rowStyle}
      >
        {body}
      </Pressable>
    );
  }
  if (onPress) {
    return (
      <Pressable
        testID={testID}
        disabled={disabled}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [...rowStyle, pressed && { opacity: 0.7 }]}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View testID={testID} accessible accessibilityLabel={label} style={rowStyle}>
      {body}
    </View>
  );
}

/** Hairline between rows inside a Section. */
export function RowDivider() {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.colors.divider }]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  top: { alignItems: 'flex-start' },
  text: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth },
});
