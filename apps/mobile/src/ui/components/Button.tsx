import {
  ActivityIndicator,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { PressableSurface } from '../motion/PressableSurface';
import { useTheme } from '../theme/ThemeProvider';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'lg' | 'md' | 'sm';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconPosition?: 'start' | 'end';
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  fullWidth?: boolean;
  /** Tight horizontal padding, for text-like actions that sit in a row. */
  compact?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const HEIGHT: Record<ButtonSize, number> = { lg: 64, md: 56, sm: 48 };

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'start',
  loading = false,
  disabled = false,
  accessibilityHint,
  fullWidth = false,
  compact = false,
  testID,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const { colors } = theme;
  const inactive = disabled || loading;

  const look = {
    primary: { bg: colors.accent, fg: colors.textOnAccent, border: colors.accent },
    secondary: { bg: colors.surface, fg: colors.textPrimary, border: colors.hairline },
    ghost: { bg: 'transparent', fg: colors.accentText, border: 'transparent' },
  }[variant];
  const fg = disabled ? colors.textDisabled : look.fg;

  const iconEl = icon && <Icon name={icon} color={fg} size={size === 'sm' ? 18 : 22} />;

  return (
    <PressableSurface
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      elevation={variant === 'ghost' ? 'flat' : variant === 'primary' ? 'raised' : 'low'}
      pressedElevation={variant === 'ghost' ? 'flat' : 'low'}
      haptic={variant === 'primary' ? 'impactLight' : false}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy: loading }}
      style={[
        styles.base,
        {
          minHeight: HEIGHT[size],
          borderRadius: theme.radius.pill,
          paddingHorizontal: compact ? theme.spacing.sm : theme.spacing.xxl,
          backgroundColor: disabled && variant !== 'ghost' ? colors.divider : look.bg,
          borderColor: disabled && variant !== 'ghost' ? colors.divider : look.border,
        },
        fullWidth && styles.fullWidth,
        style,
      ]}
    >
      <View style={[styles.row, { gap: theme.spacing.sm }]}>
        {loading ? (
          <ActivityIndicator color={fg} />
        ) : (
          <>
            {iconPosition === 'start' && iconEl}
            <Text
              variant={size === 'sm' ? 'callout' : 'button'}
              color={fg}
              numberOfLines={1}
            >
              {label}
            </Text>
            {iconPosition === 'end' && iconEl}
          </>
        )}
      </View>
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  fullWidth: { alignSelf: 'stretch' },
});
