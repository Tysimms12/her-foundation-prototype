import { audit } from './state';
import { DEFAULT_PALETTE } from './palettes';
import { validateCustom } from './theme';
import type { DayKey } from './time';
import { DAY_SECTIONS, type Appearance, type AppState, type Decorations, type CustomColors, type DaySectionId, type Mode, type PaletteId } from './types';

/** Switching mode changes the view and which commitments apply. It never deletes or alters data. */
export function setMode(state: AppState, mode: Mode, today: DayKey, nowTs: number): AppState {
  if (state.settings.mode === mode && state.dayModes[today] === mode) return state;
  const next = { ...state, settings: { ...state.settings, mode }, dayModes: { ...state.dayModes, [today]: mode } };
  return audit(next, nowTs, 'mode', `Mode changed from ${state.settings.mode} to ${mode}.`);
}

/** Choosing a preset palette clears custom overrides. Life Path is untouched. */
export function setPalette(state: AppState, paletteId: PaletteId, nowTs: number): AppState {
  const next = { ...state, settings: { ...state.settings, paletteId, custom: null } };
  return audit(next, nowTs, 'palette', `Palette set to ${paletteId}.`);
}

export type CustomOutcome = { ok: true; state: AppState } | { ok: false; error: string };

export function setCustomColors(state: AppState, custom: CustomColors, nowTs: number): CustomOutcome {
  const checked = validateCustom(custom);
  if (!checked.ok) return { ok: false, error: checked.reason };
  const next = { ...state, settings: { ...state.settings, custom: { ...checked.custom } } };
  return { ok: true, state: audit(next, nowTs, 'custom-colors', 'Custom colors applied.') };
}

/** Light, white, dark or follow the device. Colors and content are untouched. */
export function setAppearance(state: AppState, appearance: Appearance, nowTs: number): AppState {
  if (state.settings.appearance === appearance) return state;
  return audit({ ...state, settings: { ...state.settings, appearance } }, nowTs, 'appearance', `Page background set to ${appearance}.`);
}

/** Restore the default look. Content and Life Path are preserved. */
export function resetTheme(state: AppState, nowTs: number): AppState {
  const next = { ...state, settings: { ...state.settings, paletteId: DEFAULT_PALETTE, custom: null, appearance: 'white' as const } };
  return audit(next, nowTs, 'theme-reset', 'Theme reset to the default palette.');
}

export function setLifePath(state: AppState, value: number | null): AppState {
  const ok = value === null || [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33].includes(value);
  return ok ? { ...state, settings: { ...state.settings, lifePath: value } } : state;
}

export function setDayBoundary(state: AppState, minutes: number, nowTs: number): AppState {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 1440) return state;
  return audit({ ...state, settings: { ...state.settings, dayBoundaryMinutes: minutes } }, nowTs, 'day-boundary', `Day now starts at minute ${minutes}.`);
}

export function setTimeZone(state: AppState, timeZone: string, nowTs: number): AppState {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    return state;
  }
  return audit({ ...state, settings: { ...state.settings, timeZone } }, nowTs, 'time-zone', `Time zone set to ${timeZone}.`);
}

export function setFinanceEnabled(state: AppState, enabled: boolean, nowTs: number): AppState {
  return audit({ ...state, settings: { ...state.settings, financeEnabled: enabled } }, nowTs, 'finance-optout', enabled ? 'Money tracking turned on.' : 'Money tracking turned off (data kept).');
}

export function setWakeBed(state: AppState, wake: number, bed: number, nowTs: number): AppState {
  const ok = (m: number) => Number.isInteger(m) && m >= 0 && m < 1440;
  if (!ok(wake) || !ok(bed) || wake === bed) return state;
  return audit({ ...state, settings: { ...state.settings, wakeMinutes: wake, bedMinutes: bed } }, nowTs, 'wake-bed', `Wake ${wake} and bed ${bed} minutes after midnight.`);
}

export function toggleDaySection(state: AppState, id: DaySectionId): AppState {
  if (!DAY_SECTIONS.some((d) => d.id === id)) return state;
  const has = state.settings.daySections.includes(id);
  const daySections = DAY_SECTIONS.map((d) => d.id).filter((x) => (x === id ? !has : state.settings.daySections.includes(x)));
  return { ...state, settings: { ...state.settings, daySections } };
}

export function setDecorations(state: AppState, value: Decorations): AppState {
  return value === 'none' || value === 'butterflies' ? { ...state, settings: { ...state.settings, decorations: value } } : state;
}
