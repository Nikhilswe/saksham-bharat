import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

import type { StatusTone } from '../theme/tokens/colors';

export type BannerTone = 'accent' | StatusTone;

export interface BannerProps {
  tone?: BannerTone;
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

const DEFAULT_ICON: Record<BannerTone, IconName> = {
  accent: 'sparkle',
  info: 'info',
  progress: 'clock',
  success: 'check',
  warning: 'alert',
  danger: 'alert',
};

/**
 * Inline notice (offline, follow-up, dev OTP, low confidence). Tinted with a status
 * pair that is contrast-tested; warnings and errors are announced politely.
 */
export function Banner({
  tone = 'info',
  icon,
  title,
  message,
  actionLabel,
  onAction,
  testID,
}: BannerProps) {
  const theme = useTheme();
  const colors =
    tone === 'accent' ? theme.colors.accentSubtle : theme.colors.status[tone];
  const urgent = tone === 'warning' || tone === 'danger';
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={urgent ? 'polite' : 'none'}
      style={[
        styles.root,
        {
          backgroundColor: colors.bg,
          borderRadius: theme.radius.lg,
          padding: theme.spacing.lg,
          gap: theme.spacing.md,
        },
      ]}
    >
      <Icon name={icon ?? DEFAULT_ICON[tone]} color={colors.fg} size={22} />
      <View style={[styles.body, { gap: theme.spacing.xxs }]} accessible>
        <Text variant="headline" color={colors.fg}>
          {title}
        </Text>
        {message ? (
          <Text variant="callout" color={colors.fg}>
            {message}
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
          <Text variant="headline" color={colors.fg}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'flex-start' },
  body: { flex: 1 },
  action: { justifyContent: 'center', alignSelf: 'center' },
});
