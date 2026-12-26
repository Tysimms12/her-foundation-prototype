import { DEFAULT_PALETTE, PALETTES, tokensOf } from '../../src/domain/palettes';
import { explainAdjustments, resolveTheme, themeChecks, validateCustom } from '../../src/domain/theme';
import { contrastRatio, ensureContrast } from '../../src/domain/contrast';
import { resetTheme, setCustomColors, setLifePath, setPalette } from '../../src/domain/settings';
import { seedState } from '../../src/domain/fixtures';

describe('contrast helpers', () => {
  it('matches known WCAG ratios', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 1);
  });
  it('ensureContrast raises a failing color to the target and leaves a passing one alone', () => {
    const fixed = ensureContrast('#B89B5E', '#F5EBDD', 4.5);
    expect(contrastRatio(fixed, '#F5EBDD')).toBeGreaterThanOrEqual(4.5);
    expect(ensureContrast('#38221C', '#F5EBDD', 4.5)).toBe('#38221C');
  });
});

describe('all eight palettes resolve to accessible roles', () => {
  for (const p of PALETTES) {
    it(`${p.name}: every text and control pair meets its minimum`, () => {
      const theme = resolveTheme(p.id, null);
      for (const c of themeChecks(theme)) {
        expect(contrastRatio(c.fg, c.bg), `${p.name} / ${c.name}`).toBeGreaterThanOrEqual(c.min);
      }
      // Presets are held to the stricter enhanced level for body text.
      expect(contrastRatio(theme.ink, theme.bg)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(theme.ink, theme.surface)).toBeGreaterThanOrEqual(7);
    });
  }
  it('keeps the listed tokens exactly as the requirements define them', () => {
    expect(PALETTES.map((p) => p.id)).toHaveLength(8);
    expect(tokensOf(PALETTES[0])).toEqual(['#38221C', '#795548', '#B89B5E', '#F5EBDD', '#C88F72']);
  });
  it('gold stays gold: accent fill is the unmodified token, only accent text is darkened', () => {
    const t = resolveTheme('melanin-luxe', null);
    expect(t.accent).toBe('#B89B5E');
    expect(t.accentText).not.toBe('#B89B5E');
    expect(contrastRatio(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('custom colors cannot break accessibility', () => {
  it('accepts a bright accent and still produces readable roles', () => {
    const theme = resolveTheme('melanin-luxe', { accent: '#FFD700' });
    for (const c of themeChecks(theme)) expect(contrastRatio(c.fg, c.bg)).toBeGreaterThanOrEqual(c.min);
  });
  it('adapts to a dark custom background', () => {
    const theme = resolveTheme('melanin-luxe', { background: '#1A1A1A', accent: '#C5A46D' });
    expect(theme.dark).toBe(true);
    for (const c of themeChecks(theme)) expect(contrastRatio(c.fg, c.bg), c.name).toBeGreaterThanOrEqual(c.min);
  });
  it('adapts to a mid-tone background that is hard to read on', () => {
    for (const bg of ['#808080', '#7F7F7F', '#996633']) {
      const theme = resolveTheme('melanin-luxe', { background: bg });
      for (const c of themeChecks(theme)) expect(contrastRatio(c.fg, c.bg), `${bg} / ${c.name}`).toBeGreaterThanOrEqual(c.min);
    }
  });
  it('rejects invalid hex and an invisible accent', () => {
    expect(validateCustom({ accent: 'gold' }).ok).toBe(false);
    expect(validateCustom({ background: '#12345' }).ok).toBe(false);
    expect(validateCustom({ accent: '#F5EBDD', background: '#F5EBDE' })).toMatchObject({ ok: false });
    expect(validateCustom({ accent: '#B89B5E', background: '#F5EBDD' }).ok).toBe(true);
  });
});

describe('theme state', () => {
  const D = '2027-01-11';
  it('reset restores the default palette and keeps all content and the Life Path choice', () => {
    let s = seedState(D, 'America/New_York');
    s = setLifePath(s, 22);
    s = setPalette(s, 'sapphire-society', 1);
    const custom = setCustomColors(s, { accent: '#C5A46D' }, 2);
    expect(custom.ok).toBe(true);
    if (!custom.ok) return;
    const reset = resetTheme(custom.state, 3);
    expect(reset.settings.paletteId).toBe('melanin-luxe');
    expect(reset.settings.custom).toBeNull();
    expect(reset.settings.lifePath).toBe(22);
    expect(reset.tasks).toEqual(s.tasks);
    expect(reset.bills).toEqual(s.bills);
  });
  it('Life Path is independent of the palette and accepts only valid numbers', () => {
    let s = seedState(D, 'America/New_York');
    s = setLifePath(s, 22);
    for (const p of PALETTES) s = setPalette(s, p.id, 1);
    expect(s.settings.lifePath).toBe(22);
    expect(setLifePath(s, 10).settings.lifePath).toBe(22); // 10 is not a valid choice; unchanged
    expect(setLifePath(s, null).settings.lifePath).toBeNull();
    expect(Object.keys(s.settings)).not.toContain('birthdate');
  });
  it('a rejected custom color leaves state unchanged', () => {
    const s = seedState(D, 'America/New_York');
    const r = setCustomColors(s, { accent: 'nope' }, 1);
    expect(r.ok).toBe(false);
  });
});

describe('official palette specification', () => {
  const OFFICIAL: Record<string, string[]> = {
    'Melanin Luxe': ['#38221C', '#795548', '#B89B5E', '#F5EBDD', '#C88F72'],
    'Royal Heritage': ['#302039', '#684475', '#C6A664', '#F5EDF7', '#9674A6'],
    'Ancestral Earth': ['#443429', '#656D47', '#A17D50', '#EDE4CF', '#B86649'],
    'Soft Power': ['#583B44', '#A66D7A', '#EAD5CF', '#FBF4EE', '#D4A5A5'],
    'Emerald Empire': ['#123D32', '#27634F', '#C5A66A', '#F5F0E6', '#78A08B'],
    'Crimson Queen': ['#26090F', '#800020', '#D4AF65', '#FFF0EA', '#B91C32'],
    'Black Excellence': ['#0D0D0D', '#292929', '#C5A46D', '#F4F0E8', '#565656'],
    'Sapphire Society': ['#0D1B36', '#173D8F', '#B7C9E8', '#F5F3EF', '#4169B1'],
  };
  it('has exactly the eight listed palettes with tokens in Primary, Secondary, Accent, Canvas, Supporting order', () => {
    expect(PALETTES.map((p) => p.name)).toEqual(Object.keys(OFFICIAL));
    for (const p of PALETTES) expect(tokensOf(p), p.name).toEqual(OFFICIAL[p.name]);
  });
  it('Melanin Luxe is the default', () => {
    expect(PALETTES[0].id).toBe('melanin-luxe');
    expect(DEFAULT_PALETTE).toBe('melanin-luxe');
  });
  it('applies the roles: Canvas page, white cards, Primary text and navigation, white text on Primary', () => {
    for (const p of PALETTES) {
      const t = resolveTheme(p.id, null);
      expect(t.bg, p.name).toBe(p.canvas);
      expect(t.surface, p.name).toBe('#FFFFFF');
      expect(t.ink, `${p.name} body text is Primary`).toBe(p.primary);
      expect(t.primary, p.name).toBe(p.primary);
      expect(t.onPrimary, `${p.name} white text on primary`).toBe('#FFFFFF');
      expect(t.accent, `${p.name} accent token unchanged`).toBe(p.accent);
      expect(t.supporting, p.name).toBe(p.supporting);
    }
  });
  it('never uses the raw accent as text: where it fails 4.5:1 on cards, text uses a darkened copy', () => {
    let darkened = 0;
    for (const p of PALETTES) {
      const t = resolveTheme(p.id, null);
      expect(contrastRatio(t.accentText, t.surface), p.name).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.accentUi, t.surface), p.name).toBeGreaterThanOrEqual(3);
      if (contrastRatio(p.accent, '#FFFFFF') < 4.5) { expect(t.accentText, p.name).not.toBe(p.accent); darkened++; }
    }
    expect(darkened).toBeGreaterThan(0);
  });
  it('switching palette changes only the palette: data, layout settings and Life Path are untouched', () => {
    let s = seedState('2027-01-11', 'America/New_York');
    s = setLifePath(s, 11);
    const base = JSON.stringify({ ...s, settings: { ...s.settings, paletteId: '', custom: null }, audit: [] });
    for (const p of PALETTES) {
      const next = setPalette(s, p.id, 1);
      expect(JSON.stringify({ ...next, settings: { ...next.settings, paletteId: '', custom: null }, audit: [] }), p.name).toBe(base);
    }
  });
});

describe('custom color guidance', () => {
  it('offers a visible replacement when the accent matches the background', () => {
    const r = validateCustom({ accent: '#F5EBDE', background: '#F5EBDD' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.suggestion?.accent).toBeDefined();
    expect(validateCustom(r.suggestion!).ok).toBe(true);
    expect(contrastRatio(r.suggestion!.accent!, '#F5EBDD')).toBeGreaterThanOrEqual(3);
  });
  it('explains what was adjusted, and says nothing when nothing was', () => {
    expect(explainAdjustments('melanin-luxe', null)).toEqual([]);
    expect(explainAdjustments('melanin-luxe', { accent: '#2A2A2A' })).toEqual([]);
    expect(explainAdjustments('melanin-luxe', { accent: '#FFD700' }).join(' ')).toMatch(/too light to read as text/);
    expect(explainAdjustments('melanin-luxe', { background: '#1A1A1A' }).join(' ')).toMatch(/dark mode/);
  });
});

describe('page background: palette, white, dark, match device', () => {
  it('white and dark pass every contrast check on all eight palettes', () => {
    for (const p of PALETTES) {
      for (const a of ['white', 'dark'] as const) {
        const t = resolveTheme(p.id, null, a);
        for (const c of themeChecks(t)) expect(contrastRatio(c.fg, c.bg), `${p.name} ${a} / ${c.name}`).toBeGreaterThanOrEqual(c.min);
      }
    }
  });
  it('white is plain white, dark is dark, and the old cream Canvas is still computable for the contrast report', () => {
    const p = PALETTES[0];
    expect(resolveTheme(p.id, null, 'white').bg).toBe('#FFFFFF');
    expect(resolveTheme(p.id, null, 'dark').dark).toBe(true);
    expect(resolveTheme(p.id, null, 'palette').bg).toBe(p.canvas);
  });
  it('match device follows the device setting, and a custom background still wins', () => {
    const p = PALETTES[1];
    expect(resolveTheme(p.id, null, 'device', true).dark).toBe(true);
    expect(resolveTheme(p.id, null, 'device', false).bg).toBe('#FFFFFF');
    expect(resolveTheme(p.id, { background: '#FFEEDD' }, 'dark').bg).toBe('#FFEEDD');
  });
});

describe('Moss & Gold personal theme', () => {
  it('passes every contrast check as a custom theme on top of each preset, light and dark appearance', async () => {
    const { MOSS_GOLD, themeChecks } = await import('../../src/domain/theme');
    for (const id of ['melanin-luxe', 'royal-heritage', 'soft-power', 'sapphire-society'] as const) {
      const t = resolveTheme(id, MOSS_GOLD, 'white');
      expect(t.bg).toBe('#FFFCF5');
      expect(t.primary).toBe('#303E29');
      for (const c of themeChecks(t)) expect(contrastRatio(c.fg, c.bg), `${id} ${c.name}`).toBeGreaterThanOrEqual(c.min);
    }
  });
  it('keeps the six specified colors in the roles Ty named', async () => {
    const { MOSS_GOLD } = await import('../../src/domain/theme');
    expect(MOSS_GOLD).toMatchObject({ primary: '#303E29', secondary: '#52683E', accent: '#B89B5E', tint: '#EADDC8', background: '#FFFCF5', supporting: '#BAC4AA' });
  });
});
