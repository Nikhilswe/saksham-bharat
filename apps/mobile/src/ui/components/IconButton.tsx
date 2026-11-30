import { StyleSheet } from 'react-native';

import { PressableSurface } from '../motion/PressableSurface';
import { useTheme } from '../theme/ThemeProvider';

import { Icon, type IconName } from './Icon';

export interface IconButtonProps {
  icon: IconName;
  /** Required: an icon-only control must say what it does. */
  accessibilityLabel: string;
  onPress: () => void;
  variant?: 'surface' | 'accent' | 'plain';
  size?: number;
  disabled?: boolean;
  testID?: string;
}

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'surface',
  size,
  disabled,
  testID,
}: IconButtonProps) {
  const theme = useTheme();
  const { colors } = theme;
  const dimension = Math.max(
    size ?? theme.layout.minTouchTarget,
    theme.layout.minTouchTarget,
  );
  const look = {
    surface: { bg: colors.surface, fg: colors.textPrimary, border: colors.glassBorder },
    accent: { bg: colors.accent, fg: colors.textOnAccent, border: colors.accent },
    plain: { bg: 'transparent', fg: colors.textPrimary, border: 'transparent' },
  }[variant];

  return (
    <PressableSurface
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      elevation={variant === 'plain' ? 'flat' : 'low'}
      pressedElevation="flat"
      haptic={variant === 'accent' ? 'impactLight' : false}
      style={[
        styles.base,
        {
          width: dimension,
          height: dimension,
          borderRadius: dimension / 2,
          backgroundColor: look.bg,
          borderColor: look.border,
        },
      ]}
    >
      <Icon
        name={icon}
        color={disabled ? colors.textDisabled : look.fg}
        size={Math.round(dimension * 0.45)}
      />
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
