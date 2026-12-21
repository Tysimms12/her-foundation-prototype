// @vitest-environment node
// Runs only when PGRST_URL is set: talks to a REAL PostgREST server in front of a PostgreSQL that has supabase/schema.sql.
// It checks the app's sync client against real REST semantics (on_conflict, Prefer headers, revision checks, row security).
// It does not test Supabase's sign-in service: tokens are minted here with the server's test secret.
import { createHmac } from 'node:crypto';
import { SupabaseClient, syncWithSupabase, type Session } from '../../src/sync/supabase';
import { Replica } from '../../src/sync/replica';
import { recordChange, stateFromReplica } from '../../src/sync/docs';
import { seedState } from '../../src/domain/fixtures';
import { toggleChecklistItem, toggleSelfCare, setMeal } from '../../src/domain/planner';

const URL = process.env.PGRST_URL;
const SECRET = process.env.PGRST_SECRET ?? '';
const run = describe.skipIf(!URL);
const D = '2027-01-11';
const TZ = 'America/New_York';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub: string) {
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${head}.${body}.${createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')}`;
}
function client(sub: string) {
  const s: Session = { accessToken: jwt(sub), refreshToken: 'x', expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: sub, email: 'test@example.invalid' };
  const mem = new Map<string, string>([['her-sync-session', JSON.stringify(s)]]);
  return new SupabaseClient({ url: URL!, publishableKey: 'sb_publishable_test' }, { storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) } });
}
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

run('sync client against a real PostgREST', () => {
  it('two devices with the same seeded data converge, and edits travel both ways', async () => {
    const ipad = { r: new Replica('ipad'), c: client(U1), s: seedState(D, TZ) };
    const phone = { r: new Replica('iphone'), c: client(U1), s: seedState(D, TZ) };
    for (const d of [ipad, phone]) recordChange(d.r, null, d.s);
    const t0 = Date.now();
    const first = await syncWithSupabase(ipad.r, ipad.c);
    const second = await syncWithSupabase(phone.r, phone.c);
    console.log(`first sync pushed ${first.pushed} in ${Date.now() - t0} ms; second pulled ${second.pulled} pushed ${second.pushed}`);
    ipad.s = stateFromReplica(ipad.s, ipad.r);
    phone.s = stateFromReplica(phone.s, phone.r);

    // iPad edits, iPhone receives.
    const item = ipad.s.checklist[0].id;
    const a1 = toggleChecklistItem(ipad.s, item);
    recordChange(ipad.r, ipad.s, a1);
    ipad.s = a1;
    await syncWithSupabase(ipad.r, ipad.c);
    await syncWithSupabase(phone.r, phone.c);
    phone.s = stateFromReplica(phone.s, phone.r);
    expect(phone.s.checklist.find((c) => c.id === item)!.done).toBe(ipad.s.checklist.find((c) => c.id === item)!.done);

    // iPhone edits (a new page and a field), iPad receives.
    const p1 = setMeal(toggleSelfCare(phone.s, D, 'hydrate'), D, 'lunch', 'Salad');
    recordChange(phone.r, phone.s, p1);
    phone.s = p1;
    await syncWithSupabase(phone.r, phone.c);
    await syncWithSupabase(ipad.r, ipad.c);
    ipad.s = stateFromReplica(ipad.s, ipad.r);
    expect(ipad.s.dayPages[D].selfCare).toContain('hydrate');
    expect(ipad.s.dayPages[D].meals.lunch).toBe('Salad');

    // Same moment, different fields of the same page, both offline then both sync.
    const x = toggleSelfCare(ipad.s, D, 'move');
    const y = setMeal(phone.s, D, 'dinner', 'Pasta');
    recordChange(ipad.r, ipad.s, x); ipad.s = x;
    recordChange(phone.r, phone.s, y); phone.s = y;
    await syncWithSupabase(ipad.r, ipad.c);
    await syncWithSupabase(phone.r, phone.c);
    await syncWithSupabase(ipad.r, ipad.c);
    for (const d of [ipad, phone]) d.s = stateFromReplica(d.s, d.r);
    for (const d of [ipad, phone]) {
      expect(d.s.dayPages[D].selfCare).toContain('move');
      expect(d.s.dayPages[D].meals.dinner).toBe('Pasta');
    }
  }, 120_000);

  it('another account sees none of it', async () => {
    const other = client(U2);
    expect(await other.fetchRows(0)).toEqual([]);
  });

  it('a no-op sync with nothing to send makes no writes', async () => {
    const r = new Replica('ipad');
    const c = client(U1);
    const res = await syncWithSupabase(r, c);
    expect(res.pushed).toBe(0);
    expect(res.pulled).toBeGreaterThan(0);
  });

  it('handwriting: 1200 strokes upload in batches, reach the other device, and erasing syncs too', async () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `z${i}`, o: i, c: 'ink' as const, w: 2 as const, p: Array.from({ length: 80 }, (_, j) => (j % 2 ? 40 + (i % 30) * 20 : 10 + j * 5 + (i % 7))) }));
    const ipad = { r: new Replica('ipad-ink'), c: client(U2), s: seedState(D, TZ) };
    const phone = { r: new Replica('iphone-ink'), c: client(U2), s: seedState(D, TZ) };
    ipad.s = { ...ipad.s, ink: { 'd:2027-01-11': { strokes: mk(1200) } } };
    recordChange(ipad.r, null, ipad.s);
    recordChange(phone.r, null, phone.s);
    const revs = new Map<string, number>();
    const t0 = Date.now();
    const up = await syncWithSupabase(ipad.r, ipad.c, revs);
    const t1 = Date.now() - t0;
    const down = await syncWithSupabase(phone.r, phone.c);
    phone.s = stateFromReplica(phone.s, phone.r);
    console.log(`ink: pushed ${up.pushed} rows in ${t1} ms; other device pulled ${down.pulled}`);
    expect(phone.s.ink['d:2027-01-11'].strokes).toHaveLength(1200);
    // Erase 200 strokes on the iPad: rows change in parallel with their revision checks.
    const kept = ipad.s.ink['d:2027-01-11'].strokes.slice(200);
    const s2 = { ...ipad.s, ink: { 'd:2027-01-11': { strokes: kept } } };
    recordChange(ipad.r, ipad.s, s2);
    const t2 = Date.now();
    await syncWithSupabase(ipad.r, ipad.c, revs);
    console.log(`erase 200 strokes synced in ${Date.now() - t2} ms`);
    await syncWithSupabase(phone.r, phone.c);
    expect(stateFromReplica(phone.s, phone.r).ink['d:2027-01-11'].strokes).toHaveLength(1000);
  }, 300_000);
});
