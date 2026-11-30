import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import {
  resolveTextStyle,
  typeScale,
  type TypeVariant,
} from '../theme/tokens/typography';

export type TextTone = 'primary' | 'secondary' | 'disabled' | 'accent' | 'onAccent';

export interface TextProps extends RNTextProps {
  variant?: TypeVariant;
  tone?: TextTone;
  /** Explicit token colour, e.g. a tile or status `fg`. Overrides `tone`. */
  color?: string;
  align?: 'left' | 'center' | 'right';
}

/** All copy goes through this component, so scale, script fonts and contrast stay consistent. */
export function Text({
  variant = 'body',
  tone = 'primary',
  color,
  align,
  style,
  maxFontSizeMultiplier,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const toneColor = {
    primary: theme.colors.textPrimary,
    secondary: theme.colors.textSecondary,
    disabled: theme.colors.textDisabled,
    accent: theme.colors.accentText,
    onAccent: theme.colors.textOnAccent,
  }[tone];

  return (
    <RNText
      maxFontSizeMultiplier={
        maxFontSizeMultiplier ?? typeScale[variant].maxFontSizeMultiplier
      }
      style={[
        resolveTextStyle(variant, theme.script),
        { color: color ?? toneColor, textAlign: align },
        style,
      ]}
      {...rest}
    />
  );
}
