import { normalizeInk } from './ink';
import { dayKeyOf, type DayKey } from './time';
import { DEFAULT_PALETTE } from './palettes';
import { DAY_SECTIONS, type AppState, type Category, type Settings } from './types';

export const DEFAULT_WEIGHTS: Record<Category, number> = {
  finance: 25,
  consistency: 25,
  responsibilities: 20,
  projects: 15,
  selfcare: 10,
  education: 5,
};

export function defaultSettings(timeZone: string): Settings {
  return {
    timeZone,
    dayBoundaryMinutes: 4 * 60,
    mode: 'executive',
    paletteId: DEFAULT_PALETTE,
    custom: null,
    lifePath: null,
    postponeThreshold: 3,
    urgentWindowDays: 3,
    weights: { ...DEFAULT_WEIGHTS },
    financeEnabled: true,
    weekStartsOn: 1,
    appearance: 'white',
    decorations: 'butterflies',
    handwritingFont: true,
    wakeMinutes: 360,
    bedMinutes: 1320,
    daySections: DAY_SECTIONS.map((d) => d.id),
    lastRolloverDay: null,
  };
}

export function emptyState(timeZone: string): AppState {
  return {
    schemaVersion: 1,
    settings: defaultSettings(timeZone),
    tasks: [],
    events: [],
    bills: [],
    finance: { availableCents: null, paydayDay: null, paydayExpectedCents: null },
    topThree: {},
    templates: [],
    instances: [],
    dayModes: {},
    wellness: {},
    checkins: {},
    notes: [],
    blocks: [],
    routines: [],
    checklist: [],
    journal: [],
    academy: { placement: null, lessons: {} },
    dayPages: {},
    habits: [],
    habitLog: {},
    pageNotes: {},
    ink: {},
    audit: [],
  };
}

/**
 * Older saved data and backups lack the planner collections. Fill them in so every screen can rely on them.
 * Nothing existing is changed or removed.
 */
const okMinute = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1440 ? v : fallback);

export function normalizeState(x: AppState): AppState {
  const loose = x as Partial<AppState> & { settings: Partial<AppState['settings']> };
  return {
    ...x,
    settings: { ...x.settings, weekStartsOn: loose.settings.weekStartsOn === 0 ? 0 : 1, handwritingFont: loose.settings.handwritingFont !== false, appearance: (['white', 'dark', 'device'] as const).find((a) => a === loose.settings.appearance) ?? 'white', decorations: loose.settings.decorations === 'none' ? 'none' : 'butterflies', wakeMinutes: okMinute(loose.settings.wakeMinutes, 360), bedMinutes: okMinute(loose.settings.bedMinutes, 1320), daySections: Array.isArray(loose.settings.daySections) ? DAY_SECTIONS.map((d) => d.id).filter((id) => (loose.settings.daySections as string[]).includes(id)) : DAY_SECTIONS.map((d) => d.id) },
    blocks: loose.blocks ?? [],
    routines: loose.routines ?? [],
    checklist: loose.checklist ?? [],
    journal: loose.journal ?? [],
    academy: loose.academy ?? { placement: null, lessons: {} },
    dayPages: loose.dayPages ?? {},
    habits: loose.habits ?? [],
    habitLog: loose.habitLog ?? {},
    pageNotes: loose.pageNotes ?? {},
    ink: normalizeInk(loose.ink ?? {}),
  };
}

export function currentDay(state: AppState, nowTs: number): DayKey {
  return dayKeyOf(nowTs, state.settings.timeZone, state.settings.dayBoundaryMinutes);
}

export function modeOn(state: AppState, day: DayKey) {
  return state.dayModes[day] ?? state.settings.mode;
}

export function audit(state: AppState, ts: number, action: string, detail: string): AppState {
  const entry = { id: `a${ts}-${state.audit.length}`, ts, action, detail };
  return { ...state, audit: [...state.audit, entry].slice(-200) };
}
