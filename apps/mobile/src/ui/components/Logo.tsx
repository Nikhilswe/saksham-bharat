import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../theme/ThemeProvider';

export interface LogoProps {
  size?: number;
  /** Spoken name; omit when the app name is already on screen. */
  accessibilityLabel?: string;
}

/**
 * The Saksham mark: a location pin (every report is about a place) holding three voice
 * bars (the citizen speaks). Jade pin with ink bars, from theme tokens, so it works in
 * both themes. Source artwork: `assets/brand/`.
 */
export function Logo({ size = 48, accessibilityLabel }: LogoProps) {
  const { colors } = useTheme();
  return (
    <Svg
      width={size}
      height={(size * 682) / 520}
      viewBox="252 186 520 682"
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
    >
      <Path
        d="M512 868C424 772 252 622 252 446a260 260 0 1 1 520 0c0 176-172 326-260 422z"
        fill={colors.accent}
      />
      <Path d={bar(384, 386, 120)} fill={colors.textOnAccent} />
      <Path d={bar(482, 326, 240)} fill={colors.textOnAccent} />
      <Path d={bar(580, 366, 160)} fill={colors.textOnAccent} />
    </Svg>
  );
}

/** A 60-wide pill as a path (avoids `Rect`, whose x/y props are deprecated). */
function bar(x: number, y: number, h: number): string {
  const r = 30;
  return `M${x} ${y + r}a${r} ${r} 0 0 1 ${2 * r} 0v${h - 2 * r}a${r} ${r} 0 0 1 -${2 * r} 0z`;
}
