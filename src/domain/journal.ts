import type { DayKey } from './time';
import type { AppState, CheckIn, JournalEntry, Note, WellnessLog } from './types';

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

/** Optional prompts. Choosing one is never required. */
export const JOURNAL_PROMPTS: { id: string; text: string }[] = [
  { id: 'p-gratitude', text: 'What is one thing that went well today?' },
  { id: 'p-release', text: 'What do you want to set down before tomorrow?' },
  { id: 'p-proud', text: 'What is something you handled that you are proud of?' },
  { id: 'p-need', text: 'What do you need more of this week?' },
  { id: 'p-energy', text: 'What gave you energy today, and what took it?' },
  { id: 'p-next', text: 'What is one small step for tomorrow?' },
  { id: 'p-body', text: 'How did your body feel today?' },
  { id: 'p-future', text: 'What would your future self thank you for this week?' },
];

export const JOURNAL_MAX_CHARS = 5000;

/**
 * Create a journal entry for a date, or update an existing one. Blank new entries are ignored.
 * Journal text is sample data only in this prototype and is not encrypted (see the defect list).
 */
export function saveJournalEntry(state: AppState, e: { id: string; day: DayKey; promptId: string | null; text: string }, nowTs: number): AppState {
  const text = e.text.slice(0, JOURNAL_MAX_CHARS);
  const existing = state.journal.find((j) => j.id === e.id);
  if (existing) {
    if (existing.text === text && existing.promptId === e.promptId) return state;
    const next: JournalEntry = { ...existing, text, promptId: e.promptId, updatedTs: nowTs };
    return { ...state, journal: state.journal.map((j) => (j.id === e.id ? next : j)) };
  }
  if (!text.trim()) return state;
  const entry: JournalEntry = { id: e.id, day: e.day, promptId: e.promptId, text, createdTs: nowTs, updatedTs: nowTs };
  return { ...state, journal: [...state.journal, entry] };
}

export function deleteJournalEntry(state: AppState, id: string): AppState {
  return { ...state, journal: state.journal.filter((j) => j.id !== id) };
}

/** Newest date first, then newest edit first. */
export function journalByDate(state: AppState): JournalEntry[] {
  return [...state.journal].sort((a, b) => (a.day === b.day ? b.updatedTs - a.updatedTs : a.day < b.day ? 1 : -1));
}

export const promptText = (id: string | null): string | null => JOURNAL_PROMPTS.find((p) => p.id === id)?.text ?? null;
