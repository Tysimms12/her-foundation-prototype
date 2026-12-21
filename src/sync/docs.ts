import type { AppState } from '../domain/types';
import type { Replica } from './replica';
import { EMPTY_DAY_PAGE } from '../domain/planner';
import type { DayPage, MealSlot } from '../domain/types';
import { MEAL_SLOTS } from '../domain/types';

/**
 * Maps the app state to sync documents and back. Sync documents are flat objects, which is what
 * both a relational table and a document store hold. The audit log stays on the device.
 *
 * Known limitation (also in the backlog): the top-three list is one field, so two devices that
 * reorder the same day at the same time resolve by last write and the conflict is reported.
 */
type Plain = Record<string, unknown>;
export interface PlainDoc {
  collection: string;
  id: string;
  values: Plain;
}

const arrayCollections = ['tasks', 'events', 'bills', 'templates', 'instances', 'notes', 'blocks', 'routines', 'checklist', 'journal', 'habits'] as const;

/**
 * A day page is stored as flat fields (one per meal slot) so two devices that edit different parts of
 * the same page, even a page neither has saved before, merge instead of one overwriting the other.
 */
function flattenPage(p: DayPage): Plain {
  const { meals, ...rest } = p;
  const out: Plain = { ...rest };
  for (const slot of MEAL_SLOTS) out[`meal_${slot}`] = meals[slot];
  return out;
}
function unflattenPage(v: Plain): DayPage {
  const merged = { ...flattenPage(EMPTY_DAY_PAGE), ...v } as Plain;
  const meals = Object.fromEntries(MEAL_SLOTS.map((slot) => [slot, String(merged[`meal_${slot}`] ?? '')])) as Record<MealSlot, string>;
  return { selfCare: (merged.selfCare as string[]) ?? [], gratitude: (merged.gratitude as string[]) ?? [], tomorrow: (merged.tomorrow as string[]) ?? [], win: String(merged.win ?? ''), word: String(merged.word ?? ''), meals };
}
const DEFAULT_FIELDS: Record<string, Plain> = { dayPages: flattenPage(EMPTY_DAY_PAGE) };

export function docsFromState(state: AppState): PlainDoc[] {
  const out: PlainDoc[] = [];
  for (const c of arrayCollections) for (const item of state[c] as unknown as ({ id: string } & Plain)[]) out.push({ collection: c, id: item.id, values: { ...item } });
  for (const [day, ids] of Object.entries(state.topThree)) out.push({ collection: 'topThree', id: day, values: { ids } });
  for (const [day, w] of Object.entries(state.wellness)) out.push({ collection: 'wellness', id: day, values: { ...w } });
  for (const [day, c] of Object.entries(state.checkins)) out.push({ collection: 'checkins', id: day, values: { ...c } });
  for (const [day, mode] of Object.entries(state.dayModes)) out.push({ collection: 'dayModes', id: day, values: { mode } });
  for (const [day, p] of Object.entries(state.dayPages)) out.push({ collection: 'dayPages', id: day, values: flattenPage(p) });
  for (const [day, ids] of Object.entries(state.habitLog)) out.push({ collection: 'habitLog', id: day, values: { ids } });
  for (const [key, text] of Object.entries(state.pageNotes)) out.push({ collection: 'pageNotes', id: key, values: { text } });
  if (state.academy.placement) out.push({ collection: 'academyPlacement', id: 'placement', values: { ...state.academy.placement } });
  for (const [id, l] of Object.entries(state.academy.lessons)) out.push({ collection: 'academyLessons', id, values: { ...l } });
  out.push({ collection: 'settings', id: 'settings', values: { ...state.settings } });
  out.push({ collection: 'finance', id: 'finance', values: { ...state.finance } });
  return out;
}

export function applyDocsToState(base: AppState, docs: { collection: string; id: string; values: Plain }[]): AppState {
  const next: AppState = { ...base, tasks: [], events: [], bills: [], templates: [], instances: [], notes: [], blocks: [], routines: [], checklist: [], journal: [], habits: [], dayPages: {}, habitLog: {}, pageNotes: {}, academy: { placement: null, lessons: {} }, topThree: {}, wellness: {}, checkins: {}, dayModes: {} };
  for (const d of docs) {
    switch (d.collection) {
      case 'tasks': next.tasks.push(d.values as never); break;
      case 'events': next.events.push(d.values as never); break;
      case 'bills': next.bills.push(d.values as never); break;
      case 'templates': next.templates.push(d.values as never); break;
      case 'instances': next.instances.push(d.values as never); break;
      case 'notes': next.notes.push(d.values as never); break;
      case 'blocks': next.blocks.push(d.values as never); break;
      case 'routines': next.routines.push(d.values as never); break;
      case 'checklist': next.checklist.push(d.values as never); break;
      case 'journal': next.journal.push(d.values as never); break;
      case 'habits': next.habits.push(d.values as never); break;
      case 'dayPages': next.dayPages[d.id] = unflattenPage(d.values); break;
      case 'habitLog': next.habitLog[d.id] = d.values.ids as string[]; break;
      case 'pageNotes': next.pageNotes[d.id] = String(d.values.text ?? ''); break;
      case 'academyPlacement': next.academy.placement = d.values as never; break;
      case 'academyLessons': next.academy.lessons[d.id] = d.values as never; break;
      case 'topThree': next.topThree[d.id] = d.values.ids as string[]; break;
      case 'wellness': next.wellness[d.id] = d.values as never; break;
      case 'checkins': next.checkins[d.id] = d.values as never; break;
      case 'dayModes': next.dayModes[d.id] = d.values.mode as never; break;
      case 'settings': next.settings = d.values as never; break;
      case 'finance': next.finance = d.values as never; break;
    }
  }
  return next;
}

/** Record the difference between two states into a replica as field-level writes and tombstones. */
export function recordChange(replica: Replica, prev: AppState | null, next: AppState): void {
  const before = new Map((prev ? docsFromState(prev) : []).map((d) => [`${d.collection}/${d.id}`, d]));
  const after = new Map(docsFromState(next).map((d) => [`${d.collection}/${d.id}`, d]));
  for (const [key, d] of after) {
    const prevValues = before.get(key)?.values;
    if (JSON.stringify(prevValues) === JSON.stringify(d.values)) continue;
    // A page that is new here only writes the fields that differ from a blank page, so the other device's edits to the same page survive.
    const defaults = prevValues ? undefined : DEFAULT_FIELDS[d.collection];
    const values = defaults ? Object.fromEntries(Object.entries(d.values).filter(([k, v]) => JSON.stringify(defaults[k]) !== JSON.stringify(v))) : d.values;
    replica.put(d.collection, d.id, values);
  }
  for (const [key, d] of before) if (!after.has(key)) replica.remove(d.collection, d.id);
}

export function stateFromReplica(base: AppState, replica: Replica): AppState {
  return applyDocsToState(base, replica.visibleDocs());
}
