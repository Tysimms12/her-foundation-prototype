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

export interface CustomColors {
  accent?: string;
  background?: string;
}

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
  audit: AuditEntry[];
}
