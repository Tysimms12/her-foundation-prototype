/** WCAG 2.x relative luminance and contrast helpers. Pure functions, no DOM. */

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isHex(value: unknown): value is string {
  return typeof value === 'string' && hexToRgb(value) !== null;
}

export function rgbToHex([r, g, b]: Rgb): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

export function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) throw new Error(`Invalid color: ${hex}`);
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Linear blend in sRGB space. t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const ra = hexToRgb(a)!;
  const rb = hexToRgb(b)!;
  return rgbToHex([ra[0] + (rb[0] - ra[0]) * t, ra[1] + (rb[1] - ra[1]) * t, ra[2] + (rb[2] - ra[2]) * t]);
}

/**
 * Nudge `fg` toward black or white (whichever raises contrast against `bg`) until the target
 * ratio is met. Returns the original color when it already passes.
 */
export function ensureContrast(fg: string, bg: string, target: number): string {
  if (contrastRatio(fg, bg) >= target) return fg;
  const toward = contrastRatio('#000000', bg) >= contrastRatio('#FFFFFF', bg) ? '#000000' : '#FFFFFF';
  for (let i = 1; i <= 100; i++) {
    const candidate = mix(fg, toward, i / 100);
    if (contrastRatio(candidate, bg) >= target) return candidate;
  }
  return toward;
}

/** The first candidate that meets the target, else the candidate with the highest contrast. */
export function pickReadable(bg: string, candidates: string[], target = 4.5): string {
  for (const c of candidates) if (contrastRatio(c, bg) >= target) return c;
  return candidates.reduce((best, c) => (contrastRatio(c, bg) > contrastRatio(best, bg) ? c : best), candidates[0]);
}
