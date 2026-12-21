import { Clock, compareHLC, type HLC } from './hlc';

/**
 * Field-level last-writer-wins replication.
 *
 * Every field of every document carries the stamp of the write that set it. Two replicas that
 * have seen the same set of writes converge to the same document regardless of delivery order,
 * duplicates or delay. This is the conflict model the real sync provider must reproduce; the
 * provider itself is not chosen or built yet (see docs/ARCHITECTURE-REVISION.md).
 */

export interface FieldValue {
  v: unknown;
  t: HLC;
}

export interface SyncDoc {
  collection: string;
  id: string;
  fields: Record<string, FieldValue>;
  /** Tombstone stamp. A field written after the tombstone brings the document back. */
  deleted: HLC | null;
}

export interface Conflict {
  key: string;
  field: string;
  kept: unknown;
  lost: unknown;
}

export type DocKey = string;
export const keyOf = (collection: string, id: string): DocKey => `${collection}/${id}`;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const maxStamp = (a: HLC | null, b: HLC | null): HLC | null => (a && b ? (compareHLC(a, b) >= 0 ? a : b) : a ?? b);

export function isVisible(doc: SyncDoc): boolean {
  if (!doc.deleted) return true;
  return Object.values(doc.fields).some((f) => compareHLC(f.t, doc.deleted as HLC) > 0);
}

/** Merge two versions of one document. Commutative, associative and idempotent. */
export function mergeDoc(a: SyncDoc, b: SyncDoc): SyncDoc {
  const fields: Record<string, FieldValue> = {};
  for (const name of new Set([...Object.keys(a.fields), ...Object.keys(b.fields)])) {
    const fa = a.fields[name];
    const fb = b.fields[name];
    fields[name] = fa && fb ? (compareHLC(fa.t, fb.t) >= 0 ? fa : fb) : (fa ?? fb);
  }
  return { collection: a.collection, id: a.id, fields, deleted: maxStamp(a.deleted, b.deleted) };
}

export function docsEqual(a: SyncDoc, b: SyncDoc): boolean {
  const names = new Set([...Object.keys(a.fields), ...Object.keys(b.fields)]);
  for (const n of names) {
    const fa = a.fields[n];
    const fb = b.fields[n];
    if (!fa || !fb || compareHLC(fa.t, fb.t) !== 0) return false;
  }
  return (a.deleted === null && b.deleted === null) || (!!a.deleted && !!b.deleted && compareHLC(a.deleted, b.deleted) === 0);
}

export interface ReplicaSnapshot {
  node: string;
  cursor: number;
  docs: SyncDoc[];
  base: [DocKey, Record<string, HLC>][];
  dirty: DocKey[];
}

export class Replica {
  readonly clock: Clock;
  private docs = new Map<DocKey, SyncDoc>();
  /** Stamps as of the last completed sync, used to tell a concurrent edit from a plain update. */
  private base = new Map<DocKey, Record<string, HLC>>();
  private dirty = new Set<DocKey>();
  cursor = 0;
  conflicts: Conflict[] = [];

  constructor(
    readonly node: string,
    physical?: () => number,
  ) {
    this.clock = new Clock(node, physical);
  }

  put(collection: string, id: string, values: Record<string, unknown>): void {
    const key = keyOf(collection, id);
    const doc = this.docs.get(key) ?? { collection, id, fields: {}, deleted: null };
    let changed = false;
    for (const [name, v] of Object.entries(values)) {
      const cur = doc.fields[name];
      if (cur && same(cur.v, v) && (!doc.deleted || compareHLC(cur.t, doc.deleted) > 0)) continue;
      doc.fields[name] = { v, t: this.clock.now() };
      changed = true;
    }
    if (changed || !this.docs.has(key)) {
      this.docs.set(key, doc);
      this.dirty.add(key);
    }
  }

  remove(collection: string, id: string): void {
    const key = keyOf(collection, id);
    const doc = this.docs.get(key);
    if (!doc || (doc.deleted && !isVisible(doc))) return;
    doc.deleted = this.clock.now();
    this.dirty.add(key);
  }

  get(collection: string, id: string): SyncDoc | undefined {
    return this.docs.get(keyOf(collection, id));
  }

  visibleDocs(): { collection: string; id: string; values: Record<string, unknown> }[] {
    return [...this.docs.values()]
      .filter(isVisible)
      .map((d) => ({ collection: d.collection, id: d.id, values: Object.fromEntries(Object.entries(d.fields).map(([k, f]) => [k, f.v])) }));
  }

  pendingCount(): number {
    return this.dirty.size;
  }

  pendingDocs(): SyncDoc[] {
    return [...this.dirty].map((k) => structuredClone(this.docs.get(k) as SyncDoc));
  }

  /** Merge documents received from the server. Returns conflicts where both sides changed the same field. */
  applyRemote(remote: SyncDoc[]): Conflict[] {
    const found: Conflict[] = [];
    for (const r of remote) {
      const key = keyOf(r.collection, r.id);
      for (const f of Object.values(r.fields)) this.clock.observe(f.t);
      if (r.deleted) this.clock.observe(r.deleted);
      const local = this.docs.get(key);
      if (!local) {
        this.docs.set(key, structuredClone(r));
        continue;
      }
      const base = this.base.get(key) ?? {};
      for (const [name, rf] of Object.entries(r.fields)) {
        const lf = local.fields[name];
        if (!lf || same(lf.v, rf.v)) continue;
        const b = base[name];
        const localChanged = !b || compareHLC(lf.t, b) > 0;
        const remoteChanged = !b || compareHLC(rf.t, b) > 0;
        if (localChanged && remoteChanged) {
          const keepLocal = compareHLC(lf.t, rf.t) >= 0;
          found.push({ key, field: name, kept: keepLocal ? lf.v : rf.v, lost: keepLocal ? rf.v : lf.v });
        }
      }
      const merged = mergeDoc(local, r);
      this.docs.set(key, merged);
      if (!docsEqual(merged, r)) this.dirty.add(key); // we know something the server does not
    }
    this.conflicts.push(...found);
    return found;
  }

  /** Plain data that can be stored on the device and restored after the app closes. */
  snapshot(): ReplicaSnapshot {
    return { node: this.node, cursor: this.cursor, docs: structuredClone([...this.docs.values()]), base: structuredClone([...this.base]), dirty: [...this.dirty] };
  }

  static restore(s: ReplicaSnapshot, physical?: () => number): Replica {
    const r = new Replica(s.node, physical);
    r.cursor = s.cursor;
    for (const d of s.docs) {
      r.docs.set(keyOf(d.collection, d.id), structuredClone(d));
      for (const f of Object.values(d.fields)) r.clock.observe(f.t);
      if (d.deleted) r.clock.observe(d.deleted);
    }
    r.base = new Map(structuredClone(s.base));
    r.dirty = new Set(s.dirty);
    return r;
  }

  markSynced(keys: DocKey[]): void {
    for (const key of keys) {
      const doc = this.docs.get(key);
      if (!doc) continue;
      this.base.set(key, Object.fromEntries(Object.entries(doc.fields).map(([n, f]) => [n, f.t])));
      this.dirty.delete(key);
    }
  }
}
