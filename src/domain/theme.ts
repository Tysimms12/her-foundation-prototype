import { contrastRatio, ensureContrast, isHex, luminance, mix, pickReadable } from './contrast';
import { getPalette } from './palettes';
import type { Appearance, CustomColors, PaletteId } from './types';

/** Resolved color roles. Every text role is guaranteed to meet WCAG AA against its background. */
export interface Theme {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  primary: string;
  onPrimary: string;
  /** Fill behind the selected navigation tab; text on it still meets 4.5:1. */
  navSelected: string;
  accent: string;
  onAccent: string;
  /** Accent darkened (if needed) so it can be used as text or a thin line. */
  accentText: string;
  /** Accent darkened only as far as needed to be a visible 3:1 indicator (progress bars). */
  accentUi: string;
  /** Palette Secondary, adjusted to at least 3:1 on cards. Used for borders and outlines. */
  secondary: string;
  /** Palette Supporting. Decorative only; never carries text or meaning. */
  supporting: string;
  border: string;
  /**
   * D2 color-block roles. All are backgrounds that ink (the Primary text color) reads on at 4.5:1 or better,
   * built from Supporting, Accent and Secondary. They tint cards, headers and trackers; no meaning rides on color alone.
   */
  tintSupporting: string;
  tintAccent: string;
  tintSecondary: string;
  headerFill: string;
  /** Secondary used as a solid label fill, with readable text on it. */
  labelSecondary: string;
  onLabelSecondary: string;
  focus: string;
  good: string;
  warn: string;
  critical: string;
  dark: boolean;
  /** Full-width soft header fill on calm pages. Only a custom Supporting color switches this on; presets keep the open header. */
  headerBand: string | null;
}

/** Ty's personal theme (approved 2026-12-22). Applied through the custom-colors system; the eight presets are untouched. */
export const MOSS_GOLD: CustomColors = {
  primary: '#303E29', // deep olive: text, navigation, main buttons
  secondary: '#52683E', // moss green: borders and outlines
  accent: '#B89B5E', // antique gold
  tint: '#EADDC8', // champagne
  background: '#FFFCF5', // warm ivory
  supporting: '#BAC4AA', // soft sage
};

export type CustomResult = { ok: true; custom: CustomColors } | { ok: false; reason: string; suggestion?: CustomColors };

/** Reject custom colors that cannot be made accessible. Valid colors are accepted and adapted. */
export function validateCustom(custom: CustomColors): CustomResult {
  for (const [name, value] of Object.entries(custom)) {
    if (value !== undefined && !isHex(value)) return { ok: false, reason: `${name} must be a six-digit hex color such as #B89B5E.` };
  }
  if (custom.accent && custom.background && contrastRatio(custom.accent, custom.background) < 1.5) {
    const bgc = custom.background;
    const alt = ensureContrast(custom.accent, bgc, 3).toUpperCase();
    return { ok: false, reason: `Accent is too close to the background to be seen. ${alt} keeps your hue and is visible.`, suggestion: { ...custom, accent: alt } };
  }
  return { ok: true, custom };
}

/** The strongest blend of `base` into `surface`, starting at `start`, that ink still reads on at 4.5:1. */
function tintFor(base: string, surface: string, texts: string[], start: number): string {
  for (let a = start; a > 0.04; a -= 0.03) {
    const t = mix(surface, base, a);
    if (texts.every((c) => contrastRatio(c, t) >= 4.5)) return t;
  }
  return surface;
}

/**
 * `appearance` picks the page background: the palette's Canvas (default), white, dark (the palette's Primary
 * pulled toward black) or the device setting. A custom background color, when set, wins over all of these.
 */
export function resolveTheme(paletteId: PaletteId, custom: CustomColors | null, appearance: Appearance = 'palette', deviceDark = false): Theme {
  const palette = getPalette(paletteId);
  const mode: Appearance = appearance === 'device' ? (deviceDark ? 'dark' : 'white') : appearance;
  const baseBg = mode === 'white' ? '#FFFFFF' : mode === 'dark' ? mix(palette.primary, '#000000', 0.55) : palette.canvas;
  const pick = (v: string | undefined, fallback: string) => (v && isHex(v) ? v.toUpperCase() : fallback);
  const palPrimary = pick(custom?.primary, palette.primary);
  const palSecondary = pick(custom?.secondary, palette.secondary);
  const palSupporting = pick(custom?.supporting, palette.supporting);
  const bg = custom?.background && isHex(custom.background) ? custom.background.toUpperCase() : baseBg;
  // Light text wins over dark text below this luminance (equal contrast with black at about 0.179).
  const dark = luminance(bg) < 0.179;
  // Cards are white on light pages. On a dark custom page they sit slightly off the page color.
  const surface = !dark ? '#FFFFFF' : luminance(bg) < 0.05 ? mix(bg, '#FFFFFF', 0.08) : mix(bg, '#000000', 0.1);
  // Body text is the palette's Primary. It must read on both the page and the cards.
  const inkCandidate = dark ? '#F5F0E6' : palPrimary;
  const ink = ensureContrast(ensureContrast(inkCandidate, bg, 7), surface, 7);
  // Secondary text sits on both the page and cards, so it must read on both.
  const champagne = custom?.tint && isHex(custom.tint) ? custom.tint.toUpperCase() : null;
  // Secondary text must also read on the champagne tint when one is chosen, so the tint is not thrown away.
  const muted = ensureContrast(ensureContrast(ensureContrast(mix(ink, surface, 0.3), surface, 4.5), bg, 4.5), champagne ?? surface, 4.5);
  // Navigation and main buttons: Primary with white text. On a dark custom page, a lifted tone of that page.
  const primary = dark ? mix(bg, '#FFFFFF', 0.18) : palPrimary;
  const onPrimary = pickReadable(primary, ['#FFFFFF', bg, '#000000']);
  let navSelected = primary;
  for (const t of [0.22, 0.16, 0.1, 0.05]) {
    const candidate = mix(primary, onPrimary, t);
    if (contrastRatio(onPrimary, candidate) >= 4.5) { navSelected = candidate; break; }
  }
  const accent = (custom?.accent && isHex(custom.accent) ? custom.accent : palette.accent).toUpperCase();
  const onAccent = pickReadable(accent, [ink, '#000000', '#FFFFFF']);
  // The accent token itself is decorative. Wherever it must be read as text or seen as an essential
  // indicator, a darkened copy that meets the minimum is used instead.
  const accentUi = ensureContrast(accent, surface, 3);
  // Secondary: supporting interface elements (borders, outlines), adjusted to at least 3:1.
  const secondary = ensureContrast(dark ? mix(ink, surface, 0.45) : palSecondary, surface, 3);
  const focus = ensureContrast(dark ? '#FFD166' : primary, surface, 3);
  const tintSupporting = tintFor(palSupporting, surface, [ink, muted], 0.34);
  const tintAccent = champagne && contrastRatio(ink, champagne) >= 4.5 && contrastRatio(muted, champagne) >= 4.5 ? champagne : tintFor(accent, surface, [ink, muted], 0.4);
  const tintSecondary = tintFor(secondary, surface, [ink, muted], 0.24);
  // The header is the full Supporting color when ink reads on it, otherwise the strongest blend that does.
  const headerFill = contrastRatio(ink, palSupporting) >= 4.5 && !dark ? palSupporting : tintFor(palSupporting, surface, [ink], 0.7);
  // Anything read as colored text must work on the deepest card tint, which is darker than white.
  const deepest = [tintSupporting, tintAccent, tintSecondary].reduce((a, b) => (luminance(b) < luminance(a) ? b : a));
  const accentText = ensureContrast(accent, deepest, 4.5);
  const labelSecondary = secondary;
  const onLabelSecondary = pickReadable(secondary, ['#FFFFFF', ink, '#000000']);
  return {
    bg,
    surface,
    ink,
    muted,
    primary,
    onPrimary,
    navSelected,
    accent,
    onAccent,
    accentText,
    accentUi,
    secondary,
    border: secondary,
    tintSupporting,
    tintAccent,
    tintSecondary,
    headerFill,
    labelSecondary,
    onLabelSecondary,
    supporting: palSupporting,
    focus,
    good: ensureContrast('#1B6B3A', deepest, 4.5),
    warn: ensureContrast('#8A5A00', deepest, 4.5),
    critical: ensureContrast('#A4161A', deepest, 4.5),
    dark,
    headerBand: custom?.supporting && isHex(custom.supporting) && !dark ? headerFill : null,
  };
}

/** Pairs that must pass WCAG AA, with the minimum ratio. Presets are additionally tested at 7:1 for body text. */
export function themeChecks(theme: Theme): { name: string; fg: string; bg: string; min: number }[] {
  return [
    { name: 'Text on page', fg: theme.ink, bg: theme.bg, min: 4.5 },
    { name: 'Text on cards', fg: theme.ink, bg: theme.surface, min: 4.5 },
    { name: 'Muted text on cards', fg: theme.muted, bg: theme.surface, min: 4.5 },
    { name: 'Muted text on page', fg: theme.muted, bg: theme.bg, min: 4.5 },
    { name: 'Accent text on cards', fg: theme.accentText, bg: theme.surface, min: 4.5 },
    { name: 'Text on accent buttons', fg: theme.onAccent, bg: theme.accent, min: 4.5 },
    { name: 'Text on navigation', fg: theme.onPrimary, bg: theme.primary, min: 4.5 },
    { name: 'Text on selected navigation', fg: theme.onPrimary, bg: theme.navSelected, min: 4.5 },
    { name: 'Progress indicator on cards', fg: theme.accentUi, bg: theme.surface, min: 3 },
    { name: 'Borders and controls', fg: theme.border, bg: theme.surface, min: 3 },
    { name: 'Accent text on deepest tint', fg: theme.accentText, bg: [theme.tintSupporting, theme.tintAccent, theme.tintSecondary].reduce((a, b) => (luminance(b) < luminance(a) ? b : a)), min: 4.5 },
    { name: 'Text on supporting tint', fg: theme.ink, bg: theme.tintSupporting, min: 4.5 },
    { name: 'Text on accent tint', fg: theme.ink, bg: theme.tintAccent, min: 4.5 },
    { name: 'Text on secondary tint', fg: theme.ink, bg: theme.tintSecondary, min: 4.5 },
    { name: 'Muted text on supporting tint', fg: theme.muted, bg: theme.tintSupporting, min: 4.5 },
    { name: 'Muted text on accent tint', fg: theme.muted, bg: theme.tintAccent, min: 4.5 },
    { name: 'Muted text on secondary tint', fg: theme.muted, bg: theme.tintSecondary, min: 4.5 },
    { name: 'Text on page header', fg: theme.ink, bg: theme.headerFill, min: 4.5 },
    { name: 'Text on secondary label', fg: theme.onLabelSecondary, bg: theme.labelSecondary, min: 4.5 },
    { name: 'Focus ring', fg: theme.focus, bg: theme.surface, min: 3 },
    { name: 'Good status text', fg: theme.good, bg: theme.surface, min: 4.5 },
    { name: 'Warning status text', fg: theme.warn, bg: theme.surface, min: 4.5 },
    { name: 'Critical status text', fg: theme.critical, bg: theme.surface, min: 4.5 },
  ];
}

export function themeToCssVars(theme: Theme): Record<string, string> {
  return {
    '--bg': theme.bg,
    '--surface': theme.surface,
    '--ink': theme.ink,
    '--muted': theme.muted,
    '--primary': theme.primary,
    '--on-primary': theme.onPrimary,
    '--nav-selected': theme.navSelected,
    '--accent': theme.accent,
    '--on-accent': theme.onAccent,
    '--accent-text': theme.accentText,
    '--border': theme.border,
    '--secondary': theme.secondary,
    '--accent-ui': theme.accentUi,
    '--supporting': theme.supporting,
    '--tint-sp': theme.tintSupporting,
    '--tint-a': theme.tintAccent,
    '--tint-s': theme.tintSecondary,
    '--header-fill': theme.headerFill,
    '--calm-header': theme.headerBand ?? 'transparent',
    '--calm-header-px': theme.headerBand ? '1rem' : '0px',
    '--calm-header-r': theme.headerBand ? '0 0 1.4rem 1.4rem' : '0',
    '--bf-line': theme.accentText,
    '--bf-edge': theme.accent,
    '--bf-wing': theme.tintAccent,
    '--bf-body': theme.ink,
    '--label-s': theme.labelSecondary,
    '--on-label-s': theme.onLabelSecondary,
    '--focus': theme.focus,
    '--good': theme.good,
    '--warn': theme.warn,
    '--critical': theme.critical,
  };
}


/** Plain-language list of what was changed to keep a custom choice readable. Empty means nothing was needed. */
export function explainAdjustments(paletteId: PaletteId, custom: CustomColors | null): string[] {
  if (!custom) return [];
  const palette = getPalette(paletteId);
  const t = resolveTheme(paletteId, custom);
  const out: string[] = [];
  if (custom.background && t.dark) out.push('Dark background: text, cards and navigation colors were rebuilt for dark mode so everything stays readable.');
  else if (custom.background && t.ink !== (custom.primary ?? palette.primary).toUpperCase()) out.push(`Text color changed to ${t.ink} so it reads on your background (${contrastRatio(t.ink, t.bg).toFixed(1)}:1).`);
  if (custom.accent && t.accentText !== t.accent) out.push(`${t.accent} is too light to read as text (${contrastRatio(t.accent, t.surface).toFixed(1)}:1 on cards). Text uses ${t.accentText} (${contrastRatio(t.accentText, t.surface).toFixed(1)}:1). Your accent stays as a decorative highlight.`);
  return out;
}
