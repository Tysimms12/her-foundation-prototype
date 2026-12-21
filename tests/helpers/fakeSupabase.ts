/**
 * A stand-in for the two Supabase endpoints the app uses, written from supabase/schema.sql and the PostgREST
 * conventions. It lets the CLIENT code be tested (requests, revision checks, owner scoping, offline, expiry).
 * It is not Supabase and proves nothing about Supabase itself: the real privacy rules are checked by running
 * supabase/rls-test.sql in the real project.
 */
interface Row {
  owner_id: string;
  key: string;
  doc: unknown;
  rev: number;
  seq: number;
  updated_at: string;
}

export class FakeSupabase {
  online = true;
  nowS = 1_800_000_000;
  accessLifetimeS = 3600;
  failNextWrites = 0;
  readonly requests: { method: string; path: string; headers: Record<string, string>; body?: unknown }[] = [];
  private users = new Map<string, { id: string; password: string }>();
  private access = new Map<string, { userId: string; expires: number }>();
  private refresh = new Map<string, string>();
  private rows = new Map<string, Row>();
  private seq = 0;
  private n = 0;
  /** Simulate another device writing between this client's read and write. */
  beforeNextPatch: (() => void) | null = null;
  /** Runs before every PATCH (to simulate a busy neighbour that always writes first). */
  beforeEveryPatch: (() => void) | null = null;

  constructor(readonly publishableKey = 'sb_publishable_TEST') {}

  addUser(email: string, password: string): string {
    const id = `00000000-0000-0000-0000-${String(++this.n).padStart(12, '0')}`;
    this.users.set(email, { id, password });
    return id;
  }

  rowsOf(userId: string): Row[] {
    return [...this.rows.values()].filter((r) => r.owner_id === userId);
  }

  /** Directly write a row as the server would (used to simulate another device). */
  put(userId: string, key: string, doc: unknown): Row {
    const k = `${userId}|${key}`;
    const cur = this.rows.get(k);
    const row: Row = { owner_id: userId, key, doc, rev: cur ? cur.rev + 1 : 1, seq: ++this.seq, updated_at: 'now' };
    this.rows.set(k, row);
    return row;
  }

  readonly fetch: typeof fetch = async (input, init = {}) => {
    if (!this.online) throw new TypeError('Failed to fetch');
    const url = new URL(String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    this.requests.push({ method, path: url.pathname + url.search, headers, body });
    const json = (status: number, data: unknown) => new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    if (headers.apikey !== this.publishableKey) return json(401, { message: 'Invalid API key' });

    if (url.pathname === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const u = this.users.get(body.email);
        if (!u || u.password !== body.password) return json(400, { error: 'invalid_grant' });
        return json(200, this.issue(body.email, u.id));
      }
      if (grant === 'refresh_token') {
        const uid = this.refresh.get(body.refresh_token);
        if (!uid) return json(400, { error: 'invalid_grant' });
        this.refresh.delete(body.refresh_token);
        const email = [...this.users.entries()].find(([, u]) => u.id === uid)![0];
        return json(200, this.issue(email, uid));
      }
    }
    if (url.pathname === '/auth/v1/logout') return json(204, undefined);

    if (url.pathname === '/rest/v1/sync_docs') {
      const bearer = (headers.authorization ?? '').replace(/^Bearer /, '');
      const sess = this.access.get(bearer);
      if (!sess || sess.expires <= this.nowS) return json(401, { message: 'JWT expired' }); // anonymous or expired: no access
      const uid = sess.userId;
      const q = url.searchParams;
      const mine = () => [...this.rows.values()].filter((r) => r.owner_id === uid); // row-level security
      const matches = (r: Row) => {
        const eq = (col: string) => q.get(col)?.startsWith('eq.') ? q.get(col)!.slice(3) : null;
        if (eq('key') !== null && r.key !== eq('key')) return false;
        if (eq('rev') !== null && String(r.rev) !== eq('rev')) return false;
        if (eq('owner_id') !== null && r.owner_id !== eq('owner_id')) return false;
        const gt = q.get('seq')?.startsWith('gt.') ? Number(q.get('seq')!.slice(3)) : null;
        if (gt !== null && !(r.seq > gt)) return false;
        return true;
      };
      const out = (r: Row) => ({ key: r.key, doc: r.doc, rev: r.rev, seq: r.seq });
      if (method === 'GET') {
        const limit = Number(q.get('limit') ?? 1000);
        return json(200, mine().filter(matches).sort((a, b) => a.seq - b.seq).slice(0, limit).map(out));
      }
      if (this.failNextWrites > 0) {
        this.failNextWrites -= 1;
        return json(500, { message: 'boom' });
      }
      if (method === 'POST') {
        const made: unknown[] = [];
        for (const item of body as { key: string; doc: unknown; owner_id?: string }[]) {
          if (item.owner_id && item.owner_id !== uid) return json(403, { message: 'row-level security' });
          if (this.rows.has(`${uid}|${item.key}`)) continue; // resolution=ignore-duplicates
          made.push(out(this.put(uid, item.key, item.doc)));
        }
        return json(201, made);
      }
      if (method === 'PATCH') {
        this.beforeEveryPatch?.();
        this.beforeNextPatch?.();
        this.beforeNextPatch = null;
        const hit = mine().filter(matches);
        const updated = hit.map((r) => out(this.put(uid, r.key, body.doc)));
        for (const r of hit) { const cur = this.rows.get(`${uid}|${r.key}`)!; cur.rev = body.rev; }
        return json(200, updated.map((u) => ({ ...u, rev: body.rev })));
      }
      if (method === 'DELETE') {
        if (![...q.keys()].some((k) => k === 'owner_id' || k === 'key')) return json(400, { message: 'DELETE requires a filter' });
        for (const r of mine().filter(matches)) this.rows.delete(`${uid}|${r.key}`);
        return json(204, undefined);
      }
    }
    return json(404, {});
  };

  private issue(email: string, userId: string) {
    const at = `at-${++this.n}`;
    const rt = `rt-${++this.n}`;
    this.access.set(at, { userId, expires: this.nowS + this.accessLifetimeS });
    this.refresh.set(rt, userId);
    return { access_token: at, refresh_token: rt, expires_in: this.accessLifetimeS, user: { id: userId, email } };
  }
}
