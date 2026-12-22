import type { DayKey } from './time';
import { completeTask, reopenTask } from './tasks';
import type { AppState, ChecklistItem, DayPage, Habit, MealSlot, PlanBlock, Routine } from './types';

export const BLOCK_MIN_DURATION = 15;
export const BLOCK_MAX_DURATION = 480;
export const DURATIONS = [15, 30, 45, 60, 90, 120, 180] as const;

/** Time blocks you can add without typing. */
export const QUICK_BLOCKS = ['Focus block', 'Meal', 'Movement', 'Errands', 'Rest', 'Study', 'Calls', 'Home reset'] as const;
/** Checklist lines you can add without typing. */
export const HOUSEHOLD_ITEMS = ['Laundry', 'Dishes', 'Tidy one surface', 'Take out trash', 'Groceries', 'Reset the kitchen'] as const;

/**
 * Hours shown on the Day schedule, from waking to bedtime. A bedtime at or before the wake time means the next morning,
 * so 4 PM to 8 AM gives hours 16 through 32 (labelled "next day" after midnight).
 */
export function scheduleWindow(wakeMinutes: number, bedMinutes: number): { startH: number; endH: number } {
  const bed = bedMinutes <= wakeMinutes ? bedMinutes + 1440 : bedMinutes;
  return { startH: Math.floor(wakeMinutes / 60), endH: Math.max(Math.floor(wakeMinutes / 60) + 1, Math.ceil(bed / 60) - (bed % 60 === 0 ? 0 : 1)) };
}

export const QUICK_ITEMS = ['Pack bag', 'Prep a meal', 'Laundry', 'Reply to messages', 'Water plants', 'Tidy one surface', 'Take a walk', 'Plan tomorrow'] as const;

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

export function addBlock(state: AppState, b: { id: string; day: DayKey; startMin: number; durMin: number; title: string; taskId?: string | null; routineId?: string | null }): AppState {
  const title = b.title.trim().slice(0, 120);
  if (!title) return state;
  if (state.blocks.some((x) => x.id === b.id)) return state;
  const durMin = Math.round(clampInt(b.durMin, BLOCK_MIN_DURATION, BLOCK_MAX_DURATION) / 5) * 5;
  const block: PlanBlock = { id: b.id, day: b.day, startMin: clampInt(b.startMin, 0, 2159), durMin, title, taskId: b.taskId ?? null, routineId: b.routineId ?? null, done: false };
  return { ...state, blocks: [...state.blocks, block] };
}

export function removeBlock(state: AppState, id: string): AppState {
  return { ...state, blocks: state.blocks.filter((b) => b.id !== id) };
}

export function setBlockDuration(state: AppState, id: string, durMin: number): AppState {
  const d = Math.round(clampInt(durMin, BLOCK_MIN_DURATION, BLOCK_MAX_DURATION) / 5) * 5;
  return { ...state, blocks: state.blocks.map((b) => (b.id === id ? { ...b, durMin: d } : b)) };
}

/** Checking a block that came from a task also completes the task; unchecking reopens it. Nothing else changes. */
export function toggleBlock(state: AppState, id: string, today: DayKey): AppState {
  const b = state.blocks.find((x) => x.id === id);
  if (!b) return state;
  const done = !b.done;
  let next: AppState = { ...state, blocks: state.blocks.map((x) => (x.id === id ? { ...x, done } : x)) };
  if (b.taskId && next.tasks.some((t) => t.id === b.taskId)) next = done ? completeTask(next, b.taskId, today) : reopenTask(next, b.taskId);
  return next;
}

/** Blocks that overlap an event or another block, so the page can say so. It never blocks you from planning. */
export function overlapsOf(blockStart: number, blockEnd: number, others: { startMin: number; endMin: number; title: string }[]): string[] {
  return others.filter((o) => o.startMin < blockEnd && blockStart < o.endMin).map((o) => o.title);
}

export function addChecklistItem(state: AppState, item: { id: string; day: DayKey; title: string; area?: 'household' }): AppState {
  const title = item.title.trim().slice(0, 120);
  if (!title || state.checklist.some((c) => c.id === item.id)) return state;
  const c: ChecklistItem = { id: item.id, day: item.day, title, done: false, routineId: null, stepId: null, ...(item.area ? { area: item.area } : {}) };
  return { ...state, checklist: [...state.checklist, c] };
}

export function toggleChecklistItem(state: AppState, id: string): AppState {
  return { ...state, checklist: state.checklist.map((c) => (c.id === id ? { ...c, done: !c.done } : c)) };
}

export function removeChecklistItem(state: AppState, id: string): AppState {
  return { ...state, checklist: state.checklist.filter((c) => c.id !== id) };
}

/**
 * Add a routine's steps to a day's checklist. Ids are built from routine, step and day, so applying
 * twice (or on two devices) never doubles the steps.
 */
export function applyRoutine(state: AppState, routineId: string, day: DayKey): AppState {
  const r = state.routines.find((x) => x.id === routineId);
  if (!r) return state;
  const have = new Set(state.checklist.map((c) => c.id));
  const added: ChecklistItem[] = r.steps
    .map((s) => ({ id: `${r.id}:${s.id}:${day}`, day, title: s.title, done: false, routineId: r.id, stepId: s.id }))
    .filter((c) => !have.has(c.id));
  return added.length ? { ...state, checklist: [...state.checklist, ...added] } : state;
}

export function routineApplied(state: AppState, routineId: string, day: DayKey): boolean {
  const r = state.routines.find((x) => x.id === routineId);
  return !!r && r.steps.length > 0 && r.steps.every((s) => state.checklist.some((c) => c.id === `${r.id}:${s.id}:${day}`));
}

export function saveRoutine(state: AppState, routine: Routine): AppState {
  const steps = routine.steps.map((s) => ({ ...s, title: s.title.trim().slice(0, 120) })).filter((s) => s.title);
  const title = routine.title.trim().slice(0, 80);
  if (!title || steps.length === 0) return state;
  const clean = { ...routine, title, steps: steps.slice(0, 20) };
  const exists = state.routines.some((r) => r.id === routine.id);
  return { ...state, routines: exists ? state.routines.map((r) => (r.id === routine.id ? clean : r)) : [...state.routines, clean] };
}

export function removeRoutine(state: AppState, id: string): AppState {
  return { ...state, routines: state.routines.filter((r) => r.id !== id) };
}

export function checklistProgress(items: ChecklistItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.done).length, total: items.length };
}

// ---------- Daily page extras: self-care, meals, gratitude, win, tomorrow, habits ----------

export const SELF_CARE: { id: string; label: string }[] = [
  { id: 'hydrate', label: 'Hydrate' },
  { id: 'move', label: 'Move my body' },
  { id: 'skin', label: 'Skin care' },
  { id: 'mindful', label: 'Mindful time' },
  { id: 'phone', label: 'Phone-free time' },
  { id: 'read', label: 'Read or learn' },
  { id: 'sleep', label: 'Early night' },
];

/** Tap-to-pick answers, so a page can be filled in with very little typing. */
export const MEAL_CHOICES: Record<MealSlot, string[]> = {
  breakfast: ['Oatmeal and fruit', 'Eggs and toast', 'Yogurt bowl', 'Smoothie', 'Skipped'],
  lunch: ['Salad and protein', 'Soup and bread', 'Leftovers', 'Sandwich', 'Skipped'],
  dinner: ['Rice and veggies', 'Pasta night', 'Stir-fry', 'Eating out', 'Skipped'],
  snacks: ['Fruit', 'Nuts', 'Crackers', 'Something sweet', 'None'],
};
export const GRATITUDE_CHOICES = ['My health', 'Family', 'Friends', 'A quiet moment', 'My home', 'Good food', 'Rest', 'My progress'];
export const TOMORROW_CHOICES = ['Start with water', 'Review my top three', 'Take a walk', 'Prep tomorrow’s meals', 'Go to bed on time', 'Do the hardest thing first'];
export const WORD_CHOICES = ['Calm', 'Focus', 'Gentle', 'Bold', 'Rest', 'Joy', 'Steady', 'Grow'];
export const AFFIRMATIONS = ['Small steps, every day.', 'I am allowed to rest and still be on track.', 'Progress, not perfection.', 'I choose what matters today.', 'I can do hard things, one at a time.'];

export const EMPTY_DAY_PAGE: DayPage = { selfCare: [], meals: { breakfast: '', lunch: '', dinner: '', snacks: '' }, gratitude: [], win: '', tomorrow: [], word: '' };

export function dayPageOf(state: AppState, day: DayKey): DayPage {
  return { ...EMPTY_DAY_PAGE, ...(state.dayPages[day] ?? {}) };
}

function patchPage(state: AppState, day: DayKey, fn: (p: DayPage) => DayPage): AppState {
  return { ...state, dayPages: { ...state.dayPages, [day]: fn(dayPageOf(state, day)) } };
}

export const toggleSelfCare = (state: AppState, day: DayKey, id: string): AppState =>
  SELF_CARE.some((x) => x.id === id) ? patchPage(state, day, (p) => ({ ...p, selfCare: p.selfCare.includes(id) ? p.selfCare.filter((x) => x !== id) : [...p.selfCare, id] })) : state;

/** Choosing the same meal again clears it. */
export const setMeal = (state: AppState, day: DayKey, slot: MealSlot, value: string): AppState =>
  patchPage(state, day, (p) => ({ ...p, meals: { ...p.meals, [slot]: p.meals[slot] === value ? '' : value.slice(0, 80) } }));

/** Up to three lines. Choosing a line that is already there removes it. */
function toggleLine(list: string[], value: string): string[] {
  const v = value.trim().slice(0, 80);
  if (!v) return list;
  return list.includes(v) ? list.filter((x) => x !== v) : list.length >= 3 ? list : [...list, v];
}
export const toggleGratitude = (state: AppState, day: DayKey, v: string): AppState => patchPage(state, day, (p) => ({ ...p, gratitude: toggleLine(p.gratitude, v) }));
export const toggleTomorrow = (state: AppState, day: DayKey, v: string): AppState => patchPage(state, day, (p) => ({ ...p, tomorrow: toggleLine(p.tomorrow, v) }));
export const setWin = (state: AppState, day: DayKey, v: string): AppState => patchPage(state, day, (p) => ({ ...p, win: v.slice(0, 200) }));
export const setWord = (state: AppState, day: DayKey, v: string): AppState => patchPage(state, day, (p) => ({ ...p, word: p.word === v ? '' : v.slice(0, 30) }));

export function saveHabit(state: AppState, habit: Habit): AppState {
  const title = habit.title.trim().slice(0, 60);
  if (!title) return state;
  const exists = state.habits.some((h) => h.id === habit.id);
  return { ...state, habits: exists ? state.habits.map((h) => (h.id === habit.id ? { ...h, title } : h)) : [...state.habits, { id: habit.id, title }].slice(0, 12) };
}
export function removeHabit(state: AppState, id: string): AppState {
  // The history of ticks is kept, so adding the habit back restores it.
  return { ...state, habits: state.habits.filter((h) => h.id !== id) };
}
export function toggleHabit(state: AppState, day: DayKey, id: string): AppState {
  if (!state.habits.some((h) => h.id === id)) return state;
  const cur = state.habitLog[day] ?? [];
  return { ...state, habitLog: { ...state.habitLog, [day]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] } };
}
export const habitDone = (state: AppState, day: DayKey, id: string): boolean => (state.habitLog[day] ?? []).includes(id);

/** Typed text on a lined page (month, week, day notes). Empty text removes the entry. */
export function setPageNote(state: AppState, key: string, text: string): AppState {
  const t = text.slice(0, 5000);
  if (!t.trim()) {
    if (!(key in state.pageNotes)) return state;
    const { [key]: _gone, ...rest } = state.pageNotes;
    void _gone;
    return { ...state, pageNotes: rest };
  }
  return state.pageNotes[key] === t ? state : { ...state, pageNotes: { ...state.pageNotes, [key]: t } };
}
