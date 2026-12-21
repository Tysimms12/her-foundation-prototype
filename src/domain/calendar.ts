import { addDays, dayKeyOf, keyFromParts, partsInZone, weekdayOf, type DayKey } from './time';
import { agendaFor } from './modes';
import type { AppState, Bill, CalEvent, ChecklistItem, PlanBlock, Task } from './types';

export type WeekStart = 0 | 1;

export const firstOfMonth = (day: DayKey): DayKey => `${day.slice(0, 7)}-01`;

export function addMonths(day: DayKey, n: number): DayKey {
  const [y, m] = day.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return keyFromParts(Math.floor(idx / 12), (idx % 12) + 1, 1);
}

/** The seven days of the planner week that holds `day`. */
export function weekOf(day: DayKey, weekStartsOn: WeekStart): DayKey[] {
  const back = (weekdayOf(day) - weekStartsOn + 7) % 7;
  const start = addDays(day, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Whole weeks that cover a month, so the grid is always a clean rectangle. */
export function monthMatrix(day: DayKey, weekStartsOn: WeekStart): { day: DayKey; inMonth: boolean }[][] {
  const first = firstOfMonth(day);
  const month = first.slice(0, 7);
  const weeks: { day: DayKey; inMonth: boolean }[][] = [];
  let cursor = weekOf(first, weekStartsOn)[0];
  do {
    const row = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(cursor, i);
      return { day: d, inMonth: d.slice(0, 7) === month };
    });
    weeks.push(row);
    cursor = addDays(cursor, 7);
  } while (cursor.slice(0, 7) === month);
  return weeks;
}

export function weekdayNames(weekStartsOn: WeekStart, style: 'short' | 'long' = 'short'): string[] {
  const base = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return Array.from({ length: 7 }, (_, i) => {
    const name = base[(weekStartsOn + i) % 7];
    return style === 'long' ? name : name.slice(0, 3);
  });
}

/**
 * Minutes after local midnight of HER day `day`'s calendar date. A time after midnight but before the
 * day boundary counts as past 24:00 so it sorts at the end of the page.
 */
export function slotMinutes(ts: number, day: DayKey, timeZone: string): number {
  const p = partsInZone(ts, timeZone);
  const cal = keyFromParts(p.year, p.month, p.day);
  const m = p.hour * 60 + p.minute;
  return cal > day ? m + 1440 : cal < day ? m - 1440 : m;
}

export interface DaySummary {
  day: DayKey;
  events: CalEvent[];
  tasks: Task[];
  bills: Bill[];
  blocks: PlanBlock[];
  checklist: ChecklistItem[];
  hasJournal: boolean;
}

/** Everything a planner page, month cell or week column needs to show for one HER day. Read only. */
export function daySummary(state: AppState, day: DayKey): DaySummary {
  const tasks = state.tasks.filter((t) => t.scheduledDay === day && t.status !== 'archived');
  return {
    day,
    events: agendaFor(state, day),
    tasks,
    bills: state.bills.filter((b) => b.dueDay === day && b.status !== 'skipped'),
    blocks: state.blocks.filter((b) => b.day === day).sort((a, b) => a.startMin - b.startMin || a.title.localeCompare(b.title)),
    checklist: state.checklist.filter((c) => c.day === day),
    hasJournal: state.journal.some((j) => j.day === day),
  };
}

/** One spoken sentence for a month cell, so screen reader users do not hear a wall of detail. */
export function describeDay(sum: DaySummary, label: string): string {
  const bits: string[] = [];
  const n = (count: number, one: string, many = one + 's') => count && bits.push(`${count} ${count === 1 ? one : many}`);
  n(sum.events.length, 'event');
  n(sum.tasks.length, 'task');
  n(sum.bills.length, 'bill due', 'bills due');
  n(sum.blocks.length, 'time block');
  if (sum.hasJournal) bits.push('journal entry');
  return bits.length ? `${label}: ${bits.join(', ')}` : `${label}: nothing planned`;
}

export { dayKeyOf };
