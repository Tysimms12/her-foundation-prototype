import { CATEGORIES, MODES, type AppState } from '../domain/types';
import { isDayKey } from '../domain/time';
import { PALETTES } from '../domain/palettes';

export const BACKUP_MAX_BYTES = 5 * 1024 * 1024;

export function exportBackup(state: AppState, nowTs: number): string {
  return JSON.stringify({ app: 'project-her', schemaVersion: 1, exportedAt: new Date(nowTs).toISOString(), data: state }, null, 2);
}

type Plain = Record<string, unknown>;
const isObj = (x: unknown): x is Plain => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';

/** Returns an error message, or null when the state is structurally valid. */
export function validateState(x: unknown): string | null {
  if (!isObj(x)) return 'The file does not contain app data.';
  if (x.schemaVersion !== 1) return 'This backup was made by a different version of the app.';
  const s = x.settings;
  if (!isObj(s)) return 'Settings are missing.';
  if (!isStr(s.timeZone)) return 'Time zone is invalid.';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: s.timeZone });
  } catch {
    return 'Time zone is invalid.';
  }
  if (typeof s.dayBoundaryMinutes !== 'number' || s.dayBoundaryMinutes < 0 || s.dayBoundaryMinutes >= 1440) return 'Day boundary is invalid.';
  if (!MODES.includes(s.mode as never)) return 'Mode is invalid.';
  if (!PALETTES.some((p) => p.id === s.paletteId)) return 'Palette is invalid.';
  if (!isObj(s.weights) || !CATEGORIES.every((c) => typeof (s.weights as Plain)[c] === 'number')) return 'Score weights are invalid.';
  for (const key of ['tasks', 'events', 'bills', 'templates', 'instances', 'notes', 'audit'] as const) {
    if (!Array.isArray(x[key])) return `The ${key} list is missing.`;
  }
  for (const t of x.tasks as unknown[]) {
    if (!isObj(t) || !isStr(t.id) || !isStr(t.title)) return 'A task is malformed.';
    if (!['open', 'done', 'archived'].includes(t.status as string)) return 'A task has an invalid status.';
    if (t.scheduledDay !== null && !isDayKey(t.scheduledDay)) return 'A task has an invalid date.';
  }
  for (const b of x.bills as unknown[]) {
    if (!isObj(b) || !isStr(b.id) || !isStr(b.payee) || !isDayKey(b.dueDay)) return 'A bill is malformed.';
    if (b.amountCents !== null && !Number.isInteger(b.amountCents)) return 'A bill amount is invalid.';
  }
  for (const e of x.events as unknown[]) {
    if (!isObj(e) || !isStr(e.id) || !isStr(e.title) || typeof e.startTs !== 'number' || typeof e.endTs !== 'number') return 'An event is malformed.';
  }
  for (const i of x.instances as unknown[]) {
    if (!isObj(i) || !isStr(i.id) || !isDayKey(i.day)) return 'A commitment record is malformed.';
  }
  for (const rec of ['topThree', 'wellness', 'checkins', 'dayModes'] as const) {
    if (!isObj(x[rec])) return `The ${rec} data is missing.`;
    for (const k of Object.keys(x[rec] as Plain)) if (!isDayKey(k)) return `The ${rec} data has an invalid date.`;
  }
  if (!isObj(x.finance)) return 'Finance data is missing.';
  return null;
}

export type ParseResult = { ok: true; state: AppState } | { ok: false; error: string };

/** Parse and validate a backup file. Nothing is applied here; the caller decides whether to replace data. */
export function parseBackup(text: string): ParseResult {
  if (new Blob([text]).size > BACKUP_MAX_BYTES) return { ok: false, error: 'The file is larger than 5 MB, so it is not a backup from this app.' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The file is not valid JSON.' };
  }
  if (!isObj(parsed) || parsed.app !== 'project-her') return { ok: false, error: 'This is not a Project HER backup file.' };
  const err = validateState(parsed.data);
  if (err) return { ok: false, error: err };
  return { ok: true, state: parsed.data as AppState };
}
