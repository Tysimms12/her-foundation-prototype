import type { AppState } from '../domain/types';
import type { Replica } from './replica';
import { EMPTY_DAY_PAGE } from '../domain/planner';
import type { DayPage, InkPage, MealSlot, Stroke } from '../domain/types';
import { sortStrokes } from '../domain/ink';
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
  // Handwriting: one small row per stroke. A stroke never changes once written, so a row is only ever added or removed.
  for (const [page, ink] of Object.entries(state.ink)) for (const s of ink.strokes) out.push({ collection: 'ink', id: `${page}~${s.id}`, values: { page, o: s.o, c: s.c, w: s.w, p: s.p } });
  out.push({ collection: 'settings', id: 'settings', values: { ...state.settings } });
  out.push({ collection: 'finance', id: 'finance', values: { ...state.finance } });
  return out;
}

/** Rebuild the handwriting from synced strokes, reusing the stroke and page objects that did not change so the writing surface does not repaint. */
function inkFromDocs(base: AppState['ink'], docs: { id: string; values: Plain }[]): AppState['ink'] {
  const known = new Map<string, Stroke>();
  for (const [pg, page] of Object.entries(base)) for (const s of page.strokes) known.set(`${pg}~${s.id}`, s);
  const byPage = new Map<string, Stroke[]>();
  for (const d of docs) {
    const page = String(d.values.page);
    const id = d.id.slice(page.length + 1);
    const old = known.get(d.id);
    const np = d.values.p as number[];
    const same = old && old.c === d.values.c && old.w === d.values.w && old.o === d.values.o && old.p.length === np.length && old.p[0] === np[0] && old.p[1] === np[1] && old.p[old.p.length - 1] === np[np.length - 1] && old.p[old.p.length - 2] === np[np.length - 2];
    const s: Stroke = same ? old : { id, o: Number(d.values.o), c: d.values.c as Stroke['c'], w: d.values.w as Stroke['w'], p: d.values.p as number[] };
    (byPage.get(page) ?? byPage.set(page, []).get(page)!).push(s);
  }
  const out: Record<string, InkPage> = {};
  for (const [page, strokes] of byPage) {
    const sorted = sortStrokes(strokes);
    const prev = base[page];
    out[page] = prev && prev.strokes.length === sorted.length && prev.strokes.every((s, i) => s === sorted[i]) ? prev : { strokes: sorted };
  }
  return out;
}

export function applyDocsToState(base: AppState, docs: { collection: string; id: string; values: Plain }[]): AppState {
  const next: AppState = { ...base, tasks: [], events: [], bills: [], templates: [], instances: [], notes: [], blocks: [], routines: [], checklist: [], journal: [], habits: [], dayPages: {}, habitLog: {}, pageNotes: {}, academy: { placement: null, lessons: {} }, topThree: {}, wellness: {}, checkins: {}, dayModes: {} };
  next.ink = inkFromDocs(base.ink, docs.filter((d) => d.collection === 'ink'));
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
    if (d.collection === 'ink' && prevValues) continue; // strokes never change
    if (JSON.stringify(prevValues) === JSON.stringify(d.values)) continue;
    // Only the fields that actually changed are written (a page that is new here is compared with a blank page).
    // Writing a field that did not change would stamp it as newer and could overwrite the other device's edit to it.
    const baseline = prevValues ?? DEFAULT_FIELDS[d.collection];
    const values = baseline ? Object.fromEntries(Object.entries(d.values).filter(([k, v]) => JSON.stringify(baseline[k]) !== JSON.stringify(v))) : d.values;
    replica.put(d.collection, d.id, values);
  }
  for (const [key, d] of before) if (!after.has(key)) replica.remove(d.collection, d.id);
}

export function stateFromReplica(base: AppState, replica: Replica): AppState {
  return applyDocsToState(base, replica.visibleDocs());
}
