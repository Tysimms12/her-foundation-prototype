import type { AppState } from '../domain/types';
import type { Replica } from './replica';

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

const arrayCollections = ['tasks', 'events', 'bills', 'templates', 'instances', 'notes'] as const;

export function docsFromState(state: AppState): PlainDoc[] {
  const out: PlainDoc[] = [];
  for (const c of arrayCollections) for (const item of state[c] as unknown as ({ id: string } & Plain)[]) out.push({ collection: c, id: item.id, values: { ...item } });
  for (const [day, ids] of Object.entries(state.topThree)) out.push({ collection: 'topThree', id: day, values: { ids } });
  for (const [day, w] of Object.entries(state.wellness)) out.push({ collection: 'wellness', id: day, values: { ...w } });
  for (const [day, c] of Object.entries(state.checkins)) out.push({ collection: 'checkins', id: day, values: { ...c } });
  for (const [day, mode] of Object.entries(state.dayModes)) out.push({ collection: 'dayModes', id: day, values: { mode } });
  out.push({ collection: 'settings', id: 'settings', values: { ...state.settings } });
  out.push({ collection: 'finance', id: 'finance', values: { ...state.finance } });
  return out;
}

export function applyDocsToState(base: AppState, docs: { collection: string; id: string; values: Plain }[]): AppState {
  const next: AppState = { ...base, tasks: [], events: [], bills: [], templates: [], instances: [], notes: [], topThree: {}, wellness: {}, checkins: {}, dayModes: {} };
  for (const d of docs) {
    switch (d.collection) {
      case 'tasks': next.tasks.push(d.values as never); break;
      case 'events': next.events.push(d.values as never); break;
      case 'bills': next.bills.push(d.values as never); break;
      case 'templates': next.templates.push(d.values as never); break;
      case 'instances': next.instances.push(d.values as never); break;
      case 'notes': next.notes.push(d.values as never); break;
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
    if (JSON.stringify(before.get(key)?.values) !== JSON.stringify(d.values)) replica.put(d.collection, d.id, d.values);
  }
  for (const [key, d] of before) if (!after.has(key)) replica.remove(d.collection, d.id);
}

export function stateFromReplica(base: AppState, replica: Replica): AppState {
  return applyDocsToState(base, replica.visibleDocs());
}
