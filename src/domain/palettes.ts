import type { PaletteId } from './types';

/**
 * Official palettes from the project's palette specification (2026-12-20).
 * Token order in the specification: Primary, Secondary, Accent, Canvas, Supporting.
 *
 *  Primary    headings, body text, navigation, main buttons (white text on it)
 *  Secondary  supporting interface elements (borders and outlines)
 *  Accent     decorative highlights, borders, progress, only where contrast allows; never low-contrast text
 *  Canvas     application background
 *  Supporting illustrations and decorative details
 *  Cards      white
 */
export interface Palette {
  id: PaletteId;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  canvas: string;
  supporting: string;
}

const p = (id: PaletteId, name: string, primary: string, secondary: string, accent: string, canvas: string, supporting: string): Palette => ({ id, name, primary, secondary, accent, canvas, supporting });

export const PALETTES: Palette[] = [
  p('melanin-luxe', 'Melanin Luxe', '#38221C', '#795548', '#B89B5E', '#F5EBDD', '#C88F72'),
  p('royal-heritage', 'Royal Heritage', '#302039', '#684475', '#C6A664', '#F5EDF7', '#9674A6'),
  p('ancestral-earth', 'Ancestral Earth', '#443429', '#656D47', '#A17D50', '#EDE4CF', '#B86649'),
  p('soft-power', 'Soft Power', '#583B44', '#A66D7A', '#EAD5CF', '#FBF4EE', '#D4A5A5'),
  p('emerald-empire', 'Emerald Empire', '#123D32', '#27634F', '#C5A66A', '#F5F0E6', '#78A08B'),
  p('crimson-queen', 'Crimson Queen', '#26090F', '#800020', '#D4AF65', '#FFF0EA', '#B91C32'),
  p('black-excellence', 'Black Excellence', '#0D0D0D', '#292929', '#C5A46D', '#F4F0E8', '#565656'),
  p('sapphire-society', 'Sapphire Society', '#0D1B36', '#173D8F', '#B7C9E8', '#F5F3EF', '#4169B1'),
];

/** The five tokens in the specification's order, for swatches. */
export const tokensOf = (x: Palette): string[] => [x.primary, x.secondary, x.accent, x.canvas, x.supporting];

export const DEFAULT_PALETTE: PaletteId = 'melanin-luxe';

export function getPalette(id: PaletteId): Palette {
  return PALETTES.find((x) => x.id === id) ?? PALETTES[0];
}
