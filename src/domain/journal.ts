import type { DayKey } from './time';
import type { AppState, CheckIn, Note, WellnessLog } from './types';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

export const EMPTY_WELLNESS: WellnessLog = { sleepHours: null, waterGlasses: 0, meals: 0, supplementsDone: false };
export const EMPTY_CHECKIN: CheckIn = { mood: 3, energy: 3, stress: 3, needs: '' };

/** Wellness is optional and never judged. Values are kept inside sensible limits. */
export function setWellness(state: AppState, day: DayKey, patch: Partial<WellnessLog>): AppState {
  const cur = state.wellness[day] ?? EMPTY_WELLNESS;
  const next: WellnessLog = { ...cur, ...patch };
  next.waterGlasses = clamp(next.waterGlasses, 0, 30);
  next.meals = clamp(next.meals, 0, 10);
  if (next.sleepHours !== null) next.sleepHours = Math.min(24, Math.max(0, Math.round(next.sleepHours * 4) / 4));
  return { ...state, wellness: { ...state.wellness, [day]: next } };
}

export function setCheckIn(state: AppState, day: DayKey, patch: Partial<CheckIn>): AppState {
  const cur = state.checkins[day] ?? EMPTY_CHECKIN;
  const next: CheckIn = { ...cur, ...patch };
  next.mood = clamp(next.mood, 1, 5);
  next.energy = clamp(next.energy, 1, 5);
  next.stress = clamp(next.stress, 1, 5);
  next.needs = next.needs.slice(0, 500);
  return { ...state, checkins: { ...state.checkins, [day]: next } };
}

/** Brain dump: capture first, sort later. Blank text is ignored. */
export function addNote(state: AppState, id: string, text: string, day: DayKey): AppState {
  const clean = text.trim().slice(0, 1000);
  if (!clean) return state;
  const note: Note = { id, text: clean, createdDay: day, taskId: null };
  return { ...state, notes: [...state.notes, note] };
}

export function removeNote(state: AppState, id: string): AppState {
  return { ...state, notes: state.notes.filter((n) => n.id !== id) };
}

/** Turn a note into a task on the master list and link them. The note is kept until dismissed. */
export function noteToTask(state: AppState, noteId: string, taskId: string, day: DayKey): AppState {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note || note.taskId) return state;
  const task = {
    id: taskId, title: note.text.slice(0, 120), essential: false, status: 'open' as const, scheduledDay: null, postponeCount: 0,
    needsReview: false, category: 'responsibilities' as const, recoveryOk: false, parentId: null, delegatedTo: null,
    createdDay: day, completedDay: null, sizeMin: null,
  };
  return { ...state, tasks: [...state.tasks, task], notes: state.notes.map((n) => (n.id === noteId ? { ...n, taskId } : n)) };
}
