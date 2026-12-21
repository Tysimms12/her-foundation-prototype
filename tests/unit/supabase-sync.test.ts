import { FakeSupabase } from '../helpers/fakeSupabase';
import { SupabaseClient, SyncError, syncWithSupabase } from '../../src/sync/supabase';
import { Replica } from '../../src/sync/replica';
import { recordChange, stateFromReplica } from '../../src/sync/docs';
import { seedState } from '../../src/domain/fixtures';
import { moveInTopThree, completeTask } from '../../src/domain/tasks';
import { setWellness } from '../../src/domain/journal';
import { exportBackup } from '../../src/data/backup';

const D = '2027-01-11';
const TZ = 'America/New_York';
const KEY = 'sb_publishable_TEST';

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

function rig() {
  const fake = new FakeSupabase(KEY);
  const owner = fake.addUser('owner@example.invalid', 'correct horse');
  const stranger = fake.addUser('stranger@example.invalid', 'other pass');
  const device = (node: string, clockStart = 1_800_000_000_000) => {
    let t = clockStart;
    const client = new SupabaseClient({ url: 'https://proj.example.invalid', publishableKey: KEY }, { fetch: fake.fetch, now: () => fake.nowS * 1000, storage: memoryStorage() });
    const replica = new Replica(node, () => (t += 1));
    return { client, replica };
  };
  return { fake, owner, stranger, device };
}

describe('Supabase client against a fake of the two endpoints', () => {
  it('signs in with the publishable key only, and never sends it as the user token', async () => {
    const { fake, device } = rig();
    const { client } = device('ipad');
    await client.signInWithPassword('owner@example.invalid', 'correct horse');
    const login = fake.requests[0];
    expect(login.path).toBe('/auth/v1/token?grant_type=password');
    expect(login.headers.apikey).toBe(KEY);
    expect(login.headers.authorization).toBeUndefined();
    const s = seedState(D, TZ);
    const { replica } = device('x');
    recordChange(replica, null, s);
    await syncWithSupabase(replica, client);
    const rest = fake.requests.filter((r) => r.path.startsWith('/rest/'));
    expect(rest.length).toBeGreaterThan(0);
    for (const r of rest) {
      expect(r.headers.apikey).toBe(KEY);
      expect(r.headers.authorization).toMatch(/^Bearer at-/);
      expect(r.headers.authorization).not.toContain(KEY);
    }
  });

  it('rejects a wrong password and does not store a session', async () => {
    const { device } = rig();
    const { client } = device('ipad');
    await expect(client.signInWithPassword('owner@example.invalid', 'nope')).rejects.toMatchObject({ kind: 'denied' });
    expect(client.session).toBeNull();
  });

  it('two devices converge on the same planner, and edits flow both ways', async () => {
    const { fake, owner, device } = rig();
    const ipad = device('ipad');
    const phone = device('iphone');
    await ipad.client.signInWithPassword('owner@example.invalid', 'correct horse');
    await phone.client.signInWithPassword('owner@example.invalid', 'correct horse');

    let ipadState = seedState(D, TZ);
    recordChange(ipad.replica, null, ipadState);
    const r1 = await syncWithSupabase(ipad.replica, ipad.client);
    expect(r1.pushed).toBeGreaterThan(20);
    expect(fake.rowsOf(owner).length).toBe(r1.pushed);

    // The phone starts empty and receives everything.
    await syncWithSupabase(phone.replica, phone.client);
    let phoneState = stateFromReplica(seedState('2000-01-01', TZ), phone.replica);
    expect(phoneState.tasks.map((t) => t.id).sort()).toEqual(ipadState.tasks.map((t) => t.id).sort());
    expect(phoneState.topThree[D]).toEqual(['t1', 't2', 't3']);

    // Phone reorders; iPad completes a different task. Both syncs, both devices end identical.
    const phoneNext = moveInTopThree(phoneState, D, 't1', 1);
    recordChange(phone.replica, phoneState, phoneNext);
    phoneState = phoneNext;
    const ipadNext = completeTask(ipadState, 't3', D);
    recordChange(ipad.replica, ipadState, ipadNext);
    ipadState = ipadNext;
    await syncWithSupabase(phone.replica, phone.client);
    await syncWithSupabase(ipad.replica, ipad.client);
    await syncWithSupabase(phone.replica, phone.client);
    const a = stateFromReplica(ipadState, ipad.replica);
    const b = stateFromReplica(phoneState, phone.replica);
    expect(a.topThree[D]).toEqual(['t2', 't1', 't3']);
    expect(b.topThree[D]).toEqual(['t2', 't1', 't3']);
    expect(a.tasks.find((t) => t.id === 't3')!.status).toBe('done');
    expect(b.tasks.find((t) => t.id === 't3')!.status).toBe('done');
    expect(exportBackup({ ...a, audit: [] }, 0)).toBe(exportBackup({ ...b, audit: [] }, 0));
  });

  it('a second owner sees none of the first owner’s rows', async () => {
    const { fake, owner, stranger, device } = rig();
    const a = device('a');
    await a.client.signInWithPassword('owner@example.invalid', 'correct horse');
    recordChange(a.replica, null, seedState(D, TZ));
    await syncWithSupabase(a.replica, a.client);
    const s = device('s');
    await s.client.signInWithPassword('stranger@example.invalid', 'other pass');
    const res = await syncWithSupabase(s.replica, s.client);
    expect(res.pulled).toBe(0);
    expect(fake.rowsOf(stranger)).toHaveLength(0);
    expect(fake.rowsOf(owner).length).toBeGreaterThan(0);
  });

  it('while offline, edits stay queued and nothing is lost; they upload when the connection returns', async () => {
    const { fake, owner, device } = rig();
    const d = device('ipad');
    await d.client.signInWithPassword('owner@example.invalid', 'correct horse');
    let s = seedState(D, TZ);
    recordChange(d.replica, null, s);
    await syncWithSupabase(d.replica, d.client);
    fake.online = false;
    const next = setWellness(s, D, { waterGlasses: 7 });
    recordChange(d.replica, s, next);
    s = next;
    await expect(syncWithSupabase(d.replica, d.client)).rejects.toMatchObject({ kind: 'offline' });
    expect(d.replica.pendingCount()).toBe(1);
    fake.online = true;
    const res = await syncWithSupabase(d.replica, d.client);
    expect(res.pushed).toBe(1);
    expect(d.replica.pendingCount()).toBe(0);
    const row = fake.rowsOf(owner).find((r) => r.key === `wellness/${D}`)!;
    expect((row.doc as { fields: { waterGlasses: { v: number } } }).fields.waterGlasses.v).toBe(7);
  });

  it('when another device writes the same row between read and write, the revision check forces a merge, not an overwrite', async () => {
    const { fake, owner, device } = rig();
    const ipad = device('ipad', 1_800_000_000_000);
    const phone = device('iphone', 1_800_000_100_000);
    await ipad.client.signInWithPassword('owner@example.invalid', 'correct horse');
    await phone.client.signInWithPassword('owner@example.invalid', 'correct horse');
    let s = seedState(D, TZ);
    recordChange(ipad.replica, null, s);
    await syncWithSupabase(ipad.replica, ipad.client);
    await syncWithSupabase(phone.replica, phone.client);
    const ps = stateFromReplica(s, phone.replica);

    // iPad edits water. The phone edits meals on the same row, and its write lands in the gap before the iPad's write.
    const i2 = setWellness(s, D, { waterGlasses: 9 });
    recordChange(ipad.replica, s, i2);
    recordChange(phone.replica, ps, setWellness(ps, D, { meals: 3 }));
    const key = `wellness/${D}`;
    fake.beforeNextPatch = () => { fake.put(owner, key, phone.replica.get('wellness', D)); };
    const before = fake.requests.filter((r) => r.method === 'PATCH').length;
    await syncWithSupabase(ipad.replica, ipad.client);
    expect(fake.requests.filter((r) => r.method === 'PATCH').length - before).toBe(2); // first refused (stale revision), second accepted
    const f = (fake.rowsOf(owner).find((r) => r.key === key)!.doc as { fields: Record<string, { v: unknown }> }).fields;
    expect(f.waterGlasses.v).toBe(9);
    expect(f.meals.v).toBe(3); // both edits survived
  });

  it('gives up with "busy" (and keeps the edit queued) if the row keeps changing underneath it', async () => {
    const { fake, owner, device } = rig();
    const d = device('ipad');
    await d.client.signInWithPassword('owner@example.invalid', 'correct horse');
    const s = seedState(D, TZ);
    recordChange(d.replica, null, s);
    await syncWithSupabase(d.replica, d.client);
    recordChange(d.replica, s, setWellness(s, D, { waterGlasses: 11 }));
    const key = `wellness/${D}`;
    fake.beforeEveryPatch = () => { fake.put(owner, key, d.replica.get('wellness', D)); };
    await expect(syncWithSupabase(d.replica, d.client)).rejects.toBeInstanceOf(SyncError);
    await expect(syncWithSupabase(d.replica, d.client)).rejects.toMatchObject({ kind: 'busy' });
    expect(d.replica.pendingCount()).toBe(1);
    fake.beforeEveryPatch = null;
    expect((await syncWithSupabase(d.replica, d.client)).pushed).toBe(1);
  });

  it('a server error mid-push keeps unsent edits queued', async () => {
    const { fake, device } = rig();
    const d = device('ipad');
    await d.client.signInWithPassword('owner@example.invalid', 'correct horse');
    recordChange(d.replica, null, seedState(D, TZ));
    fake.failNextWrites = 1;
    await expect(syncWithSupabase(d.replica, d.client)).rejects.toMatchObject({ kind: 'server' });
    expect(d.replica.pendingCount()).toBeGreaterThan(0);
    await syncWithSupabase(d.replica, d.client);
    expect(d.replica.pendingCount()).toBe(0);
  });

  it('refreshes an expiring sign-in before it lapses and asks to sign in again if refresh fails', async () => {
    const { fake, device } = rig();
    const d = device('ipad');
    await d.client.signInWithPassword('owner@example.invalid', 'correct horse');
    recordChange(d.replica, null, seedState(D, TZ));
    fake.nowS += 3600 - 30; // 30 seconds left
    await syncWithSupabase(d.replica, d.client);
    expect(fake.requests.some((r) => r.path === '/auth/v1/token?grant_type=refresh_token')).toBe(true);
    // Revoked refresh token:
    fake.nowS += 3600;
    (fake as unknown as { refresh: Map<string, string> }).refresh.clear();
    await expect(syncWithSupabase(d.replica, d.client)).rejects.toMatchObject({ kind: 'signed-out' });
    expect(d.client.session).toBeNull();
  });

  it('deleting cloud data removes only the signed-in owner’s rows', async () => {
    const { fake, owner, stranger, device } = rig();
    const a = device('a');
    const s = device('s');
    await a.client.signInWithPassword('owner@example.invalid', 'correct horse');
    await s.client.signInWithPassword('stranger@example.invalid', 'other pass');
    recordChange(a.replica, null, seedState(D, TZ));
    recordChange(s.replica, null, seedState(D, TZ));
    await syncWithSupabase(a.replica, a.client);
    await syncWithSupabase(s.replica, s.client);
    await a.client.deleteAllMine();
    expect(fake.rowsOf(owner)).toHaveLength(0);
    expect(fake.rowsOf(stranger).length).toBeGreaterThan(0);
    const del = fake.requests.filter((r) => r.method === 'DELETE').pop()!;
    expect(del.path).toContain(`owner_id=eq.${owner}`);
  });

  it('a replica survives being saved and restored, including unsent edits', async () => {
    const { device } = rig();
    const d = device('ipad');
    const s = seedState(D, TZ);
    recordChange(d.replica, null, s);
    const restored = Replica.restore(JSON.parse(JSON.stringify(d.replica.snapshot())), () => 1_900_000_000_000);
    expect(restored.pendingCount()).toBe(d.replica.pendingCount());
    expect(restored.visibleDocs()).toEqual(d.replica.visibleDocs());
    restored.put('tasks', 't1', { title: 'after restore' });
    expect(restored.get('tasks', 't1')!.fields.title.t.wall).toBeGreaterThan(1_800_000_000_000);
  });
});
