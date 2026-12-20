import { weekdayOf, type DayKey } from './time';
import { modeOn } from './state';
import type { AppState, Commitment, CommitmentInstance, InstanceStatus } from './types';
import type { ScoreItem } from './score';

export function isScheduled(template: Commitment, day: DayKey): boolean {
  return template.weekdays === null || template.weekdays.includes(weekdayOf(day));
}

/**
 * Create today's instance of each scheduled commitment. Instance ids are deterministic
 * (`commitmentId:day`), so calling this any number of times can never create a duplicate.
 * It never back-fills missed days.
 */
export function ensureInstances(state: AppState, day: DayKey): AppState {
  const have = new Set(state.instances.map((i) => i.id));
  const added: CommitmentInstance[] = [];
  for (const t of state.templates) {
    if (!isScheduled(t, day)) continue;
    const id = `${t.id}:${day}`;
    if (have.has(id)) continue;
    added.push({ id, commitmentId: t.id, day, category: t.category, status: t.optedOut ? 'optedOut' : 'pending' });
  }
  return added.length ? { ...state, instances: [...state.instances, ...added] } : state;
}

/** Did the user do anything on this day? Used to tell "missed" from "no data". */
export function hadActivity(state: AppState, day: DayKey): boolean {
  if (state.instances.some((i) => i.day === day && (i.status === 'done' || i.status === 'excused'))) return true;
  if (state.checkins[day] || state.wellness[day]) return true;
  if (state.tasks.some((t) => t.completedDay === day)) return true;
  if ((state.topThree[day] ?? []).length > 0) return true;
  if (state.notes.some((n) => n.createdDay === day)) return true;
  return false;
}

/**
 * Close a finished day. Pending commitments become "missed" only if the user was active that
 * day; on a day with no activity they become "no data" and are left out of scoring.
 */
export function closeDay(state: AppState, day: DayKey): AppState {
  const pending = state.instances.some((i) => i.day === day && i.status === 'pending');
  if (!pending) return state;
  const next: InstanceStatus = hadActivity(state, day) ? 'missed' : 'noData';
  return {
    ...state,
    instances: state.instances.map((i) => (i.day === day && i.status === 'pending' ? { ...i, status: next } : i)),
  };
}

export function setInstanceStatus(state: AppState, instanceId: string, status: 'pending' | 'done' | 'excused' | 'optedOut'): AppState {
  return {
    ...state,
    instances: state.instances.map((i) => (i.id === instanceId ? { ...i, status } : i)),
  };
}

/** Product decision: Recovery days are not scored. Nothing on them counts for or against. */
export function isScoredDay(state: AppState, day: DayKey): boolean {
  return modeOn(state, day) !== 'recovery';
}

/**
 * Score input for a day. Recovery days produce only "notApplicable" items, so they stay unscored.
 * On other days, commitments outside the day's mode are "notApplicable", not failures.
 */
export function scoreItemsForDay(state: AppState, day: DayKey): ScoreItem[] {
  const mode = modeOn(state, day);
  const scored = isScoredDay(state, day);
  const byId = new Map(state.templates.map((t) => [t.id, t]));
  return state.instances
    .filter((i) => i.day === day)
    .map((i) => {
      const t = byId.get(i.commitmentId);
      const applicable = t ? t.tiers.includes(mode) : true;
      return { category: i.category, status: scored && applicable ? i.status : ('notApplicable' as const) };
    });
}
