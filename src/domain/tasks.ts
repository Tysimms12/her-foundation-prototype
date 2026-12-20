import { type DayKey } from './time';
import { modeOn } from './state';
import { PANEL_PLANS } from './modes';
import type { AppState, Category, Task } from './types';

export function newTask(partial: Partial<Task> & { id: string; title: string; createdDay: DayKey }): Task {
  return {
    essential: false,
    status: 'open',
    scheduledDay: null,
    postponeCount: 0,
    needsReview: false,
    category: 'responsibilities' as Category,
    recoveryOk: false,
    parentId: null,
    delegatedTo: null,
    completedDay: null,
    sizeMin: null,
    ...partial,
  };
}

const patch = (state: AppState, id: string, fn: (t: Task) => Task): AppState => ({
  ...state,
  tasks: state.tasks.map((t) => (t.id === id ? fn(t) : t)),
});

export function addTask(state: AppState, task: Task): AppState {
  return { ...state, tasks: [...state.tasks, task] };
}

export function completeTask(state: AppState, id: string, today: DayKey): AppState {
  return patch(state, id, (t) => ({ ...t, status: 'done', completedDay: today, needsReview: false }));
}

export function reopenTask(state: AppState, id: string): AppState {
  return patch(state, id, (t) => ({ ...t, status: 'open', completedDay: null }));
}

export function archiveTask(state: AppState, id: string): AppState {
  return patch(state, id, (t) => ({ ...t, status: 'archived', needsReview: false }));
}

/** Moving a task to a later day counts as a postponement. */
export function rescheduleTask(state: AppState, id: string, day: DayKey | null): AppState {
  const threshold = state.settings.postponeThreshold;
  return patch(state, id, (t) => {
    const postponeCount = t.postponeCount + 1;
    return { ...t, scheduledDay: day, postponeCount, needsReview: postponeCount >= threshold };
  });
}

export function scheduleTask(state: AppState, id: string, day: DayKey | null): AppState {
  return patch(state, id, (t) => ({ ...t, scheduledDay: day }));
}

export function delegateTask(state: AppState, id: string, to: string): AppState {
  return patch(state, id, (t) => ({ ...t, delegatedTo: to.trim() || null, needsReview: false }));
}

/** "Keep going": the user reviewed it and chose to continue. Clears the prompt and the count. */
export function keepTask(state: AppState, id: string): AppState {
  return patch(state, id, (t) => ({ ...t, needsReview: false, postponeCount: 0 }));
}

/** Replace a task with smaller steps. The original is archived; the steps inherit its day. */
export function breakDownTask(state: AppState, id: string, steps: { id: string; title: string }[], today: DayKey): AppState {
  const original = state.tasks.find((t) => t.id === id);
  if (!original) return state;
  const children = steps
    .filter((s) => s.title.trim())
    .map((s) => newTask({ id: s.id, title: s.title.trim(), createdDay: today, essential: original.essential, recoveryOk: original.recoveryOk, category: original.category, scheduledDay: original.scheduledDay, parentId: original.id }));
  if (children.length === 0) return state;
  return { ...archiveTask(state, id), tasks: [...archiveTask(state, id).tasks, ...children] };
}

export function reviewQueue(state: AppState): Task[] {
  return state.tasks.filter((t) => t.status === 'open' && t.needsReview);
}

export function masterList(state: AppState): Task[] {
  return state.tasks.filter((t) => t.status === 'open' && t.scheduledDay === null);
}

export function tasksOn(state: AppState, day: DayKey): Task[] {
  return state.tasks.filter((t) => t.status !== 'archived' && t.scheduledDay === day);
}

/* ----- Top three ----- */

function eligibleIn(state: AppState, day: DayKey) {
  const plan = PANEL_PLANS[modeOn(state, day)];
  const byId = new Map(state.tasks.map((t) => [t.id, t]));
  return (id: string) => {
    const t = byId.get(id);
    return !!t && t.status !== 'archived' && plan.topThreeEligible(t);
  };
}

/** The ordered tasks the dashboard shows. Hidden-by-mode tasks stay stored, they just are not shown. */
export function topThreeView(state: AppState, day: DayKey): Task[] {
  const ok = eligibleIn(state, day);
  const byId = new Map(state.tasks.map((t) => [t.id, t]));
  const max = PANEL_PLANS[modeOn(state, day)].topThreeMax;
  return (state.topThree[day] ?? []).filter(ok).slice(0, max).map((id) => byId.get(id)!);
}

export function topThreeIsFull(state: AppState, day: DayKey): boolean {
  return topThreeView(state, day).length >= PANEL_PLANS[modeOn(state, day)].topThreeMax;
}

export function setTopThree(state: AppState, day: DayKey, ids: string[]): AppState {
  const exists = new Set(state.tasks.filter((t) => t.status !== 'archived').map((t) => t.id));
  const clean = [...new Set(ids)].filter((id) => exists.has(id)).slice(0, 3);
  return { ...state, topThree: { ...state.topThree, [day]: clean } };
}

export function addToTopThree(state: AppState, day: DayKey, id: string): AppState {
  const list = state.topThree[day] ?? [];
  if (list.includes(id) || topThreeIsFull(state, day) || !eligibleIn(state, day)(id)) return state;
  return setTopThree(state, day, [...list, id]);
}

export function removeFromTopThree(state: AppState, day: DayKey, id: string): AppState {
  return setTopThree(state, day, (state.topThree[day] ?? []).filter((x) => x !== id));
}

/** Swap with the neighbouring visible item. Positions of hidden items are left alone. */
export function moveInTopThree(state: AppState, day: DayKey, id: string, direction: -1 | 1): AppState {
  const full = [...(state.topThree[day] ?? [])];
  const ok = eligibleIn(state, day);
  const visibleIdx = full.map((x, i) => (ok(x) ? i : -1)).filter((i) => i >= 0);
  const pos = visibleIdx.findIndex((i) => full[i] === id);
  const target = pos + direction;
  if (pos < 0 || target < 0 || target >= visibleIdx.length) return state;
  const a = visibleIdx[pos];
  const b = visibleIdx[target];
  [full[a], full[b]] = [full[b], full[a]];
  return setTopThree(state, day, full);
}
