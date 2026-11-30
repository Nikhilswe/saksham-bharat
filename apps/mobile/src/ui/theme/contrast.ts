/** WCAG 2.x contrast helpers, used by tests to enforce 4.5:1 on every text pairing. */

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(color: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex?.[1]) {
    const n = Number.parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const rgba = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/i.exec(color);
  if (rgba) {
    const [, r, g, b, a] = rgba;
    return {
      r: Number(r),
      g: Number(g),
      b: Number(b),
      a: a === undefined ? 1 : Number(a),
    };
  }
  throw new Error(`Unsupported colour: ${color}`);
}

/** Composites a possibly translucent colour over an opaque background. */
export function composite(fg: string, bg: string): Rgba {
  const f = parseColor(fg);
  const b = parseColor(bg);
  const mix = (x: number, y: number) => Math.round(x * f.a + y * (1 - f.a));
  return { r: mix(f.r, b.r), g: mix(f.g, b.g), b: mix(f.b, b.b), a: 1 };
}

function luminance({ r, g, b }: Rgba): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Contrast ratio of `fg` over `bg`. Translucent colours are composited over `base`. */
export function contrastRatio(fg: string, bg: string, base = '#FFFFFF'): number {
  const background = composite(bg, base);
  const toHex = (c: Rgba) =>
    `#${[c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
  const foreground = composite(fg, toHex(background));
  const [hi, lo] = [luminance(foreground), luminance(background)].sort(
    (x, y) => y - x,
  ) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
