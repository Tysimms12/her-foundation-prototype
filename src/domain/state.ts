import { dayKeyOf, type DayKey } from './time';
import { DEFAULT_PALETTE } from './palettes';
import type { AppState, Category, Settings } from './types';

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
    audit: [],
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
