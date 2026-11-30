import Svg, { Circle, Path } from 'react-native-svg';

import type { ReactElement } from 'react';

/** SVG path for a rounded rectangle (avoids `Rect`, whose x/y props are deprecated). */
function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
}

/**
 * Stroke icon set, drawn on a 24×24 grid and stroked in `color`. Icons are decorative
 * by default; the control that contains one carries the accessibility label.
 */
const glyphs = {
  home: <Path d="M3 11l9-7 9 7v9H3z" />,
  reports: <Path d="M5 4h14v16H5zM9 9h6M9 13h6" />,
  schemes: (
    <>
      <Path d={roundedRect(4, 3, 16, 18, 2)} />
      <Path d="M8 8h8M8 12h8" />
    </>
  ),
  profile: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  video: (
    <>
      <Path d={roundedRect(2, 6, 14, 12, 3)} />
      <Path d="M16 10l6-3v10l-6-3z" />
    </>
  ),
  mic: (
    <>
      <Path d={roundedRect(9, 3, 6, 11, 3)} />
      <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  image: (
    <>
      <Path d={roundedRect(3, 4, 18, 16, 3)} />
      <Circle cx={9} cy={10} r={2} />
      <Path d="M21 16l-5-5-9 9" />
    </>
  ),
  camera: (
    <>
      <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <Circle cx={12} cy={13} r={3.5} />
    </>
  ),
  streetlight: (
    <Path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5V16h8v-2.5A6 6 0 0 0 12 3z" />
  ),
  water: <Path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" />,
  road: <Path d="M8 3L5 21M16 3l3 18M12 4v3M12 11v3M12 18v2" />,
  trash: <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  tree: <Path d="M12 21v-6M7 15h10l-5-11z" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  forward: <Path d="M5 12h14M13 6l6 6-6 6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  retake: <Path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4" />,
  play: <Path d="M8 5l11 7-11 7z" />,
  pause: <Path d="M8 5v14M16 5v14" />,
  stop: <Path d={roundedRect(6, 6, 12, 12, 2)} />,
  sparkle: <Path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />,
  edit: <Path d="M4 20h4L19 9l-4-4L4 16z" />,
  check: <Path d="M5 12l5 5 9-10" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  bell: (
    <Path d="M12 3a7 7 0 0 0-7 7v4l-2 3h18l-2-3v-4a7 7 0 0 0-7-7zM10 20a2 2 0 0 0 4 0" />
  ),
  pin: (
    <>
      <Path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" />
      <Circle cx={12} cy={9} r={2.5} />
    </>
  ),
  alert: <Path d="M12 3l10 18H2zM12 10v5M12 18v.5" />,
  refresh: <Path d="M20 12a8 8 0 1 1-3-6.2M20 4v4h-4" />,
  inbox: <Path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5" />,
  // Category glyphs (domain `CategoryGlyph`).
  drain: (
    <>
      <Path d={roundedRect(4, 4, 16, 16, 3)} />
      <Path d="M8 9h8M8 12h8M8 15h8" />
    </>
  ),
  bolt: <Path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  toilet: <Path d="M6 4h5v7H6zM4 11h14a4 4 0 0 1-4 4h-1l1 5H9l1-5H8a4 4 0 0 1-4-4z" />,
  paw: (
    <>
      <Circle cx={7} cy={10} r={1.8} />
      <Circle cx={10.5} cy={6.5} r={1.8} />
      <Circle cx={14.5} cy={6.5} r={1.8} />
      <Circle cx={18} cy={10} r={1.8} />
      <Path d="M12.5 12c-3 0-5.5 3.5-5.5 5.5 0 1.5 1.2 2.5 2.7 2.5 1.2 0 1.8-.6 2.8-.6s1.6.6 2.8.6c1.5 0 2.7-1 2.7-2.5 0-2-2.5-5.5-5.5-5.5z" />
    </>
  ),
  barrier: <Path d="M3 9h18v5H3zM6 14v6M18 14v6M7 9l5 5M13 9l5 5" />,
  noise: <Path d="M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />,
  more: (
    <>
      <Circle cx={6} cy={12} r={1.4} />
      <Circle cx={12} cy={12} r={1.4} />
      <Circle cx={18} cy={12} r={1.4} />
    </>
  ),
  // Interface glyphs.
  chevronRight: <Path d="M9 5l7 7-7 7" />,
  shield: <Path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6zM9 12l2 2 4-4" />,
  lock: (
    <>
      <Path d={roundedRect(5, 10, 14, 11, 2)} />
      <Path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  phone: (
    <Path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2" />
  ),
  download: <Path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  escalate: <Path d="M12 20V5M6 11l6-6 6 6" />,
  message: <Path d="M4 5h16v11H9l-5 4z" />,
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  wifiOff: (
    <Path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-2.4-1.7M2 9.5a15 15 0 0 1 4-2.6M22 9.5A15 15 0 0 0 11 5.6M12 20h.01" />
  ),
  sun: (
    <>
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <Path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  logout: <Path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" />,
  info: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11v6M12 7.5v.5" />
    </>
  ),
  flag: <Path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  grid: (
    <>
      <Path d={roundedRect(4, 4, 7, 7, 1.5)} />
      <Path d={roundedRect(13, 4, 7, 7, 1.5)} />
      <Path d={roundedRect(4, 13, 7, 7, 1.5)} />
      <Path d={roundedRect(13, 13, 7, 7, 1.5)} />
    </>
  ),
  upload: <Path d="M12 16V4M7 9l5-5 5 5M5 20h14" />,
} satisfies Record<string, ReactElement>;

export type IconName = keyof typeof glyphs;
export const iconNames = Object.keys(glyphs) as IconName[];

export interface IconProps {
  name: IconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}

export function Icon({ name, color, size = 24, strokeWidth = 2 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {glyphs[name]}
    </Svg>
  );
}
