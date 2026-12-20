/**
 * Day and time helpers.
 *
 * A "day" in HER is not a calendar day. It starts at a user-set boundary (minutes after local
 * midnight) so an overnight worker who finishes a shift at 07:00 is still in the day that
 * began the evening before. All helpers take an explicit IANA time zone so the rules can be
 * tested across daylight-saving changes without depending on the machine's zone.
 */

export type DayKey = string; // 'YYYY-MM-DD'

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function partsInZone(ts: number, timeZone: string): Parts {
  const out: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(new Date(ts))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function keyFromParts(year: number, month: number, day: number): DayKey {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function isDayKey(value: unknown): value is DayKey {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z'));
}

export function addDays(day: DayKey, n: number): DayKey {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return keyFromParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function weekdayOf(day: DayKey): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function compareDay(a: DayKey, b: DayKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Every day strictly after `from` up to and including `to`. Capped to protect against bad input. */
export function daysAfterThrough(from: DayKey, to: DayKey, cap = 400): DayKey[] {
  const out: DayKey[] = [];
  let cur = from;
  while (compareDay(cur, to) < 0 && out.length < cap) {
    cur = addDays(cur, 1);
    out.push(cur);
  }
  return out;
}

export function minutesOfDay(ts: number, timeZone: string): number {
  const p = partsInZone(ts, timeZone);
  return p.hour * 60 + p.minute;
}

/**
 * The HER day a timestamp belongs to. Before the boundary, the timestamp still belongs to the
 * previous calendar date. Comparing wall-clock minutes (not elapsed hours) keeps the rule stable
 * on the two clock-change nights of the year.
 */
export function dayKeyOf(ts: number, timeZone: string, boundaryMinutes: number): DayKey {
  const p = partsInZone(ts, timeZone);
  const calendar = keyFromParts(p.year, p.month, p.day);
  return p.hour * 60 + p.minute < boundaryMinutes ? addDays(calendar, -1) : calendar;
}

function offsetMinutes(ts: number, timeZone: string): number {
  const p = partsInZone(ts, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(ts / 1000) * 1000) / 60000);
}

/** Timestamp for a local wall-clock time on a calendar date (minutes after local midnight). */
export function timestampOf(calendarDay: DayKey, minutes: number, timeZone: string): number {
  const [y, m, d] = calendarDay.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0) + minutes * 60000;
  let ts = guess - offsetMinutes(guess, timeZone) * 60000;
  ts = guess - offsetMinutes(ts, timeZone) * 60000;
  return ts;
}

export function formatClock(ts: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
}

export function formatDayLabel(day: DayKey, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function minutesToHHMM(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

export function hhmmToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}
