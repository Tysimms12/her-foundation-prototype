import type { DayKey } from './time';

export type Mode = 'executive' | 'essential' | 'recovery';
export const MODES: Mode[] = ['executive', 'essential', 'recovery'];

export type Category = 'finance' | 'consistency' | 'responsibilities' | 'projects' | 'selfcare' | 'education';
export const CATEGORIES: Category[] = ['finance', 'consistency', 'responsibilities', 'projects', 'selfcare', 'education'];

export type PaletteId =
  | 'melanin-luxe'
  | 'royal-heritage'
  | 'ancestral-earth'
  | 'soft-power'
  | 'emerald-empire'
  | 'crimson-queen'
  | 'black-excellence'
  | 'sapphire-society';

/** Page background. 'palette' (the palette's cream Canvas) is no longer offered or the default; it stays only so the contrast report can still check the official Canvas colors. */
export type Appearance = 'palette' | 'white' | 'dark' | 'device';
export const APPEARANCES: Appearance[] = ['white', 'dark', 'device'];

export interface CustomColors {
  accent?: string;
  background?: string;
  /** Text, navigation and main-button color. Replaces the palette's Primary. */
  primary?: string;
  /** Borders and outlines. Replaces the palette's Secondary. */
  secondary?: string;
  /** Page header and soft tints. Replaces the palette's Supporting. */
  supporting?: string;
  /** Soft fill for highlighted rows and butterfly wings. Replaces the accent-based tint when text reads on it. */
  tint?: string;
}

export const DAY_SECTIONS = [
  { id: 'unfinished', label: 'Unfinished tasks' },
  { id: 'household', label: 'Household checklist' },
  { id: 'finance', label: 'Financial snapshot' },
  { id: 'selfcare', label: 'Self-care and habits' },
  { id: 'mood', label: 'Mood, energy and water' },
  { id: 'meals', label: 'Meal plan' },
  { id: 'reflect', label: 'Gratitude, win and tomorrow' },
] as const;
export type DaySectionId = (typeof DAY_SECTIONS)[number]['id'];

export const DECORATIONS = ['butterflies', 'none'] as const;
export type Decorations = (typeof DECORATIONS)[number];

export interface Settings {
  timeZone: string;
  /** Minutes after local midnight at which a new HER day begins. */
  dayBoundaryMinutes: number;
  mode: Mode;
  paletteId: PaletteId;
  custom: CustomColors | null;
  /** Optional, chosen by hand. No birthdate is stored. Independent of the palette. */
  lifePath: number | null;
  postponeThreshold: number;
  urgentWindowDays: number;
  weights: Record<Category, number>;
  financeEnabled: boolean;
  /** 0 = Sunday, 1 = Monday. Which day a planner week starts on. */
  weekStartsOn: 0 | 1;
  appearance: Appearance;
  /** Optional decorative details. Butterflies are drawn in the palette's gold; none turns every decoration off. */
  decorations: Decorations;
  /** Show typed planner text in the handwriting-style font. Off uses the plain font. */
  handwritingFont: boolean;
  /** Minutes after local midnight when the person wakes and goes to bed. Bed at or before wake means the next morning. Sets the Day page schedule window. */
  wakeMinutes: number;
  bedMinutes: number;
  /** Optional sections shown (folded) on the Day page. The core page (top three, schedule, checklist, brain dump) is always shown. */
  daySections: DaySectionId[];
  lastRolloverDay: DayKey | null;
}

export type TaskStatus = 'open' | 'done' | 'archived';

export interface Task {
  id: string;
  title: string;
  essential: boolean;
  status: TaskStatus;
  /** Null means the task sits on the master list, not on a day. */
  scheduledDay: DayKey | null;
  postponeCount: number;
  needsReview: boolean;
  category: Category;
  /** Still doable in Recovery mode (urgent obligations and basic care). */
  recoveryOk: boolean;
  parentId: string | null;
  delegatedTo: string | null;
  createdDay: DayKey;
  completedDay: DayKey | null;
  sizeMin: number | null;
}

export type EventKind = 'work' | 'appointment' | 'deadline' | 'commitment';

export interface CalEvent {
  id: string;
  title: string;
  startTs: number;
  endTs: number;
  kind: EventKind;
  urgent: boolean;
}

export type BillStatus = 'unpaid' | 'paid' | 'skipped';
export type BillPriority = 'auto' | 'critical' | 'high' | 'normal' | 'low';

export interface Bill {
  id: string;
  payee: string;
  /** Null means "not entered yet". It is never treated as zero. */
  amountCents: number | null;
  dueDay: DayKey;
  status: BillStatus;
  priority: BillPriority;
  paidDay: DayKey | null;
}

export interface FinanceState {
  availableCents: number | null;
  paydayDay: DayKey | null;
  paydayExpectedCents: number | null;
}

export interface Commitment {
  id: string;
  title: string;
  category: Category;
  /** Modes in which this commitment applies. Outside them it is "not applicable", never "missed". */
  tiers: Mode[];
  /** Weekdays 0 to 6 on which it is scheduled; null means every day. */
  weekdays: number[] | null;
  optedOut: boolean;
}

export type InstanceStatus = 'pending' | 'done' | 'missed' | 'excused' | 'optedOut' | 'noData';

export interface CommitmentInstance {
  id: string; // `${commitmentId}:${day}`, deterministic so it can never be created twice
  commitmentId: string;
  day: DayKey;
  category: Category;
  status: InstanceStatus;
}

export interface WellnessLog {
  sleepHours: number | null;
  waterGlasses: number;
  meals: number;
  supplementsDone: boolean;
}

export interface CheckIn {
  mood: number;
  energy: number;
  stress: number;
  needs: string;
}

export interface Note {
  id: string;
  text: string;
  createdDay: DayKey;
  taskId: string | null;
}

/** A block on a dated daily page, e.g. 9:00 to 10:00 "Focus block". Times are minutes after local midnight. */
export interface PlanBlock {
  id: string;
  day: DayKey;
  startMin: number;
  durMin: number;
  title: string;
  /** What it was made from, so the page can show a check mark for a task. */
  taskId: string | null;
  routineId: string | null;
  done: boolean;
}

export interface RoutineStep {
  id: string;
  title: string;
}

/** A reusable routine (for example "Morning reset"). Applying it to a day adds its steps as checklist items. */
export interface Routine {
  id: string;
  title: string;
  steps: RoutineStep[];
}

/** A checklist line on a dated daily page. */
export interface ChecklistItem {
  id: string;
  day: DayKey;
  title: string;
  done: boolean;
  routineId: string | null;
  stepId: string | null;
  /** Set for items on the Day page household checklist. Absent for the main checklist. */
  area?: 'household';
}

export interface JournalEntry {
  id: string;
  day: DayKey;
  promptId: string | null;
  text: string;
  createdTs: number;
  updatedTs: number;
}

export interface LessonProgress {
  /** 'skipped' = mastered by the placement check; 'mastered' = passed the quiz; 'learning' = needs the lesson. */
  status: 'learning' | 'skipped' | 'mastered';
  bestPercent: number | null;
  attempts: number;
}

export interface AcademyState {
  placement: { answers: Record<string, number>; takenTs: number } | null;
  lessons: Record<string, LessonProgress>;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snacks'];

/** The extras on a dated daily page that are not tasks, events or blocks. All optional, all tap-first. */
export interface DayPage {
  /** Ids of self-care items checked off (see SELF_CARE in planner.ts). */
  selfCare: string[];
  meals: Record<MealSlot, string>;
  gratitude: string[];
  win: string;
  tomorrow: string[];
  word: string;
}

export interface Habit {
  id: string;
  title: string;
}

export type InkColor = 'ink' | 'secondary' | 'accent';

/** One pen stroke. Points are flat [x, y, x, y ...] in page units: x runs 0 to 1000 across the page, y uses the same scale. */
export interface Stroke {
  /** Unique across devices, so handwriting can sync stroke by stroke and merge without losing either device's ink. */
  id: string;
  /** Creation time in ms (or an old-order index). Strokes draw in this order; ties break on id. */
  o: number;
  c: InkColor;
  /** 1 fine, 2 medium, 3 bold. No pressure: a plain stylus reports none. */
  w: 1 | 2 | 3;
  p: number[];
}

export interface InkPage {
  strokes: Stroke[];
}

export interface AuditEntry {
  id: string;
  ts: number;
  action: string;
  detail: string;
}

export interface AppState {
  schemaVersion: 1;
  settings: Settings;
  tasks: Task[];
  events: CalEvent[];
  bills: Bill[];
  finance: FinanceState;
  /** Ordered task ids per HER day, at most three. */
  topThree: Record<DayKey, string[]>;
  templates: Commitment[];
  instances: CommitmentInstance[];
  /** The mode in force on each day, so past scores use the mode that was active. */
  dayModes: Record<DayKey, Mode>;
  wellness: Record<DayKey, WellnessLog>;
  checkins: Record<DayKey, CheckIn>;
  notes: Note[];
  blocks: PlanBlock[];
  routines: Routine[];
  checklist: ChecklistItem[];
  journal: JournalEntry[];
  academy: AcademyState;
  dayPages: Record<DayKey, DayPage>;
  habits: Habit[];
  /** Habit ids done on each day. */
  habitLog: Record<DayKey, string[]>;
  /** Typed notes on lined pages. Keys: `m:YYYY-MM`, `w:<first day of week>`, `d:<day>`, `focus:<first day of week>`. */
  pageNotes: Record<string, string>;
  /** Handwriting, by page key (same keys as pageNotes, plus `j:<journal entry id>`). Kept on this device and in backups; not synced yet. */
  ink: Record<string, InkPage>;
  audit: AuditEntry[];
}
