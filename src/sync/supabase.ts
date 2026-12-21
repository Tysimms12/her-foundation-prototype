import { keyOf, type SyncDoc, type Replica } from './replica';

/**
 * Browser client for the Supabase project, using only fetch (no vendor library, so the app stays small).
 * It talks to two things: sign-in (GoTrue, `/auth/v1`) and one table (PostgREST, `/rest/v1/sync_docs`).
 * The table and its privacy rules are defined in supabase/schema.sql.
 *
 * Only the project address and the PUBLISHABLE key belong here. Never put the secret/service_role key
 * or the database password in the app.
 */
export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Seconds since 1970. */
  expiresAt: number;
  userId: string;
  email: string;
}

export interface Row {
  key: string;
  doc: SyncDoc;
  rev: number;
  seq: number;
}

export type SyncFailure = 'offline' | 'signed-out' | 'denied' | 'busy' | 'server';
export class SyncError extends Error {
  constructor(
    readonly kind: SyncFailure,
    message: string,
    /** Plain technical detail for the diagnostics line (HTTP status, request, the service's own words). Never holds keys or passwords. */
    readonly detail: string = '',
  ) {
    super(message);
  }
}

async function describeFailure(label: string, res: Response): Promise<string> {
  let body = '';
  try {
    body = (await res.text()).replace(/\s+/g, ' ').slice(0, 200);
  } catch {
    /* no body */
  }
  return `${label} -> HTTP ${res.status}${body ? ` ${body}` : ''}`;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const SESSION_KEY = 'her-sync-session';

export class SupabaseClient {
  private fetchImpl: typeof fetch;
  private now: () => number;
  private store: KeyValueStore | null;
  private current: Session | null = null;

  constructor(
    private readonly cfg: SupabaseConfig,
    opts: { fetch?: typeof fetch; now?: () => number; storage?: KeyValueStore | null } = {},
  ) {
    this.fetchImpl = opts.fetch ?? ((...a) => fetch(...a));
    this.now = opts.now ?? (() => Date.now());
    this.store = opts.storage === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : opts.storage;
    try {
      const raw = this.store?.getItem(SESSION_KEY);
      this.current = raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      this.current = null;
    }
  }

  get session(): Session | null {
    return this.current;
  }

  private base(path: string) {
    return `${this.cfg.url.replace(/\/+$/, '')}${path}`;
  }

  private save(s: Session | null) {
    this.current = s;
    try {
      if (s) this.store?.setItem(SESSION_KEY, JSON.stringify(s));
      else this.store?.removeItem(SESSION_KEY);
    } catch {
      /* storage full or blocked: the session then lasts until the app closes */
    }
  }

  private async call(path: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(this.base(path), init);
    } catch (e) {
      throw new SyncError('offline', 'No connection to the sync service.', `${init.method ?? 'GET'} ${path.split('?')[0]} -> request did not complete (${e instanceof Error ? e.message : 'unknown'})`);
    }
  }

  private toSession(body: { access_token: string; refresh_token: string; expires_in?: number; expires_at?: number; user?: { id: string; email?: string } }, fallbackEmail: string): Session {
    const nowS = Math.floor(this.now() / 1000);
    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresAt: body.expires_at ?? nowS + (body.expires_in ?? 3600),
      userId: body.user?.id ?? this.current?.userId ?? '',
      email: body.user?.email ?? fallbackEmail,
    };
  }

  async signInWithPassword(email: string, password: string): Promise<Session> {
    const res = await this.call('/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: this.cfg.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (res.status === 400 || res.status === 401 || res.status === 422) throw new SyncError('denied', 'Email or password was not accepted.', await describeFailure('sign-in', res));
    if (!res.ok) throw new SyncError('server', `Sign-in failed (${res.status}).`, await describeFailure('sign-in', res));
    const s = this.toSession(await res.json(), email);
    this.save(s);
    return s;
  }

  async signOut(): Promise<void> {
    const s = this.current;
    this.save(null);
    if (!s) return;
    try {
      await this.fetchImpl(this.base('/auth/v1/logout'), { method: 'POST', headers: { apikey: this.cfg.publishableKey, Authorization: `Bearer ${s.accessToken}` } });
    } catch {
      /* already signed out on this device; the server session expires by itself */
    }
  }

  /** A valid access token, refreshed shortly before it expires. */
  private async token(): Promise<string> {
    const s = this.current;
    if (!s) throw new SyncError('signed-out', 'Not signed in.');
    if (s.expiresAt - Math.floor(this.now() / 1000) > 60) return s.accessToken;
    const res = await this.call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: this.cfg.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refreshToken }),
    });
    if (res.status === 400 || res.status === 401) {
      const d = await describeFailure('refresh sign-in', res);
      this.save(null);
      throw new SyncError('signed-out', 'Your sign-in expired. Please sign in again.', d);
    }
    if (!res.ok) throw new SyncError('server', `Could not refresh sign-in (${res.status}).`, await describeFailure('refresh sign-in', res));
    const next = this.toSession(await res.json(), s.email);
    this.save({ ...next, userId: next.userId || s.userId });
    return next.accessToken;
  }

  private async rest(path: string, init: RequestInit & { prefer?: string } = {}): Promise<unknown> {
    const token = await this.token();
    const { prefer, ...rest } = init;
    const res = await this.call(`/rest/v1/${path}`, {
      ...rest,
      headers: { apikey: this.cfg.publishableKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    });
    const label = `${init.method ?? 'GET'} ${path.split('?')[0]}`;
    if (res.status === 401) {
      const d = await describeFailure(label, res);
      this.save(null);
      throw new SyncError('signed-out', 'Your sign-in expired. Please sign in again.', d);
    }
    if (res.status === 403) throw new SyncError('denied', 'The sync service refused this request.', await describeFailure(label, res));
    if (res.status === 404) throw new SyncError('server', 'The sync table was not found. The database setup may not have been run.', await describeFailure(label, res));
    if (res.status === 429) throw new SyncError('busy', 'Too many requests. Try again in a minute.', await describeFailure(label, res));
    if (!res.ok) throw new SyncError('server', `Sync service error (${res.status}).`, await describeFailure(label, res));
    const text = await res.text();
    return text ? JSON.parse(text) : [];
  }

  private userId(): string {
    if (!this.current) throw new SyncError('signed-out', 'Not signed in.');
    return this.current.userId;
  }

  /** Rows that changed after `afterSeq`, oldest first, in pages of 1000. */
  async fetchRows(afterSeq: number): Promise<Row[]> {
    const out: Row[] = [];
    let cursor = afterSeq;
    for (let page = 0; page < 50; page++) {
      const rows = (await this.rest(`sync_docs?select=key,doc,rev,seq&seq=gt.${cursor}&order=seq.asc&limit=1000`)) as Row[];
      out.push(...rows);
      if (rows.length < 1000) break;
      cursor = rows[rows.length - 1].seq;
    }
    return out;
  }

  async fetchRow(key: string): Promise<Row | null> {
    const rows = (await this.rest(`sync_docs?select=key,doc,rev,seq&key=eq.${encodeURIComponent(key)}`)) as Row[];
    return rows[0] ?? null;
  }

  /** Create a row. Returns null if it already exists (someone else created it first). */
  async insertRow(key: string, doc: SyncDoc): Promise<Row | null> {
    const rows = (await this.rest('sync_docs?on_conflict=owner_id,key&select=key,doc,rev,seq', {
      method: 'POST',
      prefer: 'return=representation,resolution=ignore-duplicates',
      body: JSON.stringify([{ key, doc }]),
    })) as Row[];
    return rows[0] ?? null;
  }

  /** Create many rows in one request. Returns the rows that were created; rows that already existed are left out. */
  async insertRows(items: { key: string; doc: SyncDoc }[]): Promise<Row[]> {
    if (items.length === 0) return [];
    return (await this.rest('sync_docs?on_conflict=owner_id,key&select=key,doc,rev,seq', {
      method: 'POST',
      prefer: 'return=representation,resolution=ignore-duplicates',
      body: JSON.stringify(items),
    })) as Row[];
  }

  /** Update a row only if nobody changed it since `expectedRev`. Returns null when it was changed. */
  async updateRow(key: string, doc: SyncDoc, expectedRev: number): Promise<Row | null> {
    const rows = (await this.rest(`sync_docs?owner_id=eq.${this.userId()}&key=eq.${encodeURIComponent(key)}&rev=eq.${expectedRev}&select=key,doc,rev,seq`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: JSON.stringify({ doc, rev: expectedRev + 1 }),
    })) as Row[];
    return rows[0] ?? null;
  }

  /** Owner-initiated deletion of everything stored in the cloud for this account. */
  async deleteAllMine(): Promise<void> {
    await this.rest(`sync_docs?owner_id=eq.${this.userId()}`, { method: 'DELETE' });
  }
}

export interface SyncResult {
  pulled: number;
  pushed: number;
  conflicts: number;
  cursor: number;
}

/** Rows are re-read from a little before the cursor, so a row committed late by another device is not missed. Merging is idempotent. */
export const PULL_OVERLAP = 50;
/** New rows per request, and changed rows in flight at once. */
const BATCH = 100;
const PARALLEL = 6;

/**
 * One sync round against the cloud table: pull and merge, push what the cloud lacks, one row at a time with a
 * revision check so two devices writing at once cannot overwrite each other (the loser re-reads, merges and retries).
 * If anything fails, local changes stay queued on the device and nothing is lost.
 */
export async function syncWithSupabase(replica: Replica, client: SupabaseClient, revCache: Map<string, number> = new Map()): Promise<SyncResult> {
  const rows = await client.fetchRows(Math.max(0, replica.cursor - PULL_OVERLAP));
  const revs = revCache;
  for (const r of rows) revs.set(r.key, r.rev);
  const conflicts = replica.applyRemote(rows.map((r) => r.doc));
  let maxSeq = rows.reduce((m, r) => Math.max(m, r.seq), replica.cursor);
  const touched = new Set(rows.map((r) => r.key));
  let pushed = 0;

  const pushOne = async (pending: { collection: string; id: string }, skipInsert = false) => {
    const key = keyOf(pending.collection, pending.id);
    let done = false;
    for (let attempt = 0; attempt < 5 && !done; attempt++) {
      const doc = replica.get(pending.collection, pending.id) as SyncDoc;
      const known = revs.get(key);
      const saved = known === undefined && !(skipInsert && attempt === 0) ? await client.insertRow(key, doc) : known === undefined ? null : await client.updateRow(key, doc, known);
      if (saved) {
        revs.set(key, saved.rev);
        maxSeq = Math.max(maxSeq, saved.seq);
        touched.add(key);
        pushed += 1;
        done = true;
      } else {
        // Someone else wrote this row first. Read it, merge, and try again with the new revision.
        const cur = await client.fetchRow(key);
        if (cur) {
          revs.set(key, cur.rev);
          maxSeq = Math.max(maxSeq, cur.seq);
          conflicts.push(...replica.applyRemote([cur.doc]));
          touched.add(key);
        } else {
          revs.delete(key);
        }
      }
    }
    if (!done) throw new SyncError('busy', 'Another device is changing the same data. Try again in a moment.');
  };

  const pending = replica.pendingDocs();
  // New rows go up in batches (handwriting is many small rows); changed rows go up a few at a time, each with its revision check.
  const fresh = pending.filter((d) => !revs.has(keyOf(d.collection, d.id)));
  const changed = pending.filter((d) => revs.has(keyOf(d.collection, d.id)));
  const leftovers: typeof pending = [];
  for (let i = 0; i < fresh.length; i += BATCH) {
    const chunk = fresh.slice(i, i + BATCH);
    const made = await client.insertRows(chunk.map((d) => ({ key: keyOf(d.collection, d.id), doc: replica.get(d.collection, d.id) as SyncDoc })));
    const madeKeys = new Set(made.map((m) => m.key));
    for (const m of made) {
      revs.set(m.key, m.rev);
      maxSeq = Math.max(maxSeq, m.seq);
      touched.add(m.key);
      pushed += 1;
    }
    for (const d of chunk) if (!madeKeys.has(keyOf(d.collection, d.id))) leftovers.push(d); // already existed: merge the old way
  }
  const queue = [...changed, ...leftovers];
  const leftoverSet = new Set(leftovers);
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const item = queue[next++];
      await pushOne(item, leftoverSet.has(item));
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));

  replica.markSynced([...touched]);
  replica.cursor = maxSeq;
  return { pulled: rows.length, pushed, conflicts: conflicts.length, cursor: maxSeq };
}
