import { Replica, mergeDoc, type SyncDoc } from '../../src/sync/replica';
import { addChecklistItem, toggleSelfCare, setMeal, setPageNote } from '../../src/domain/planner';
import { deleteJournalEntry } from '../../src/domain/journal';
import { addStroke, clearInk, eraseAt } from '../../src/domain/ink';
import { MockServer, syncOnce, type Network } from '../../src/sync/server';
import { recordChange, stateFromReplica, docsFromState, applyDocsToState } from '../../src/sync/docs';
import { Clock, compareHLC } from '../../src/sync/hlc';
import { seedState } from '../../src/domain/fixtures';
import { setWakeBed } from '../../src/domain/settings';
import { openDay } from '../../src/domain/rollover';
import { addTask, completeTask, newTask, setTopThree } from '../../src/domain/tasks';
import { addDays } from '../../src/domain/time';
import type { AppState } from '../../src/domain/types';

const TZ = 'America/New_York';
const D = '2027-01-11';

function fixture() {
  const server = new MockServer();
  const token = server.signIn('owner-1');
  let t = 1_000_000;
  const ipad = new Replica('ipad', () => (t += 10));
  const iphone = new Replica('iphone', () => (t += 10));
  const net: Record<string, Network> = { ipad: { online: true }, iphone: { online: true } };
  const sync = (r: Replica, name: 'ipad' | 'iphone') => syncOnce(r, server, token, net[name]);
  return { server, token, ipad, iphone, net, sync };
}

const val = (r: Replica, c: string, id: string, f: string) => r.get(c, id)?.fields[f]?.v;

describe('hybrid logical clock', () => {
  it('is monotonic even if the wall clock stalls or goes backwards', () => {
    let wall = 100;
    const c = new Clock('a', () => wall);
    const s1 = c.now();
    const s2 = c.now();
    wall = 50;
    const s3 = c.now();
    expect(compareHLC(s1, s2)).toBeLessThan(0);
    expect(compareHLC(s2, s3)).toBeLessThan(0);
  });
  it('orders after a stamp seen from another device', () => {
    const a = new Clock('a', () => 100);
    const b = new Clock('b', () => 10); // a slow clock
    b.observe(a.now());
    expect(compareHLC(a.now(), b.now())).toBeLessThan(0);
  });
});

describe('two devices, mock sync', () => {
  it('an edit on the iPad appears on the iPhone', () => {
    const { ipad, iphone, sync } = fixture();
    ipad.put('tasks', 't1', { title: 'Call clinic', status: 'open' });
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    expect(val(iphone, 't1'.length ? 'tasks' : '', 't1', 'title')).toBe('Call clinic');
    expect(iphone.pendingCount()).toBe(0);
  });

  it('offline edits queue locally, survive, and flush on reconnect', () => {
    const { ipad, iphone, net, sync } = fixture();
    net.ipad.online = false;
    ipad.put('tasks', 't1', { title: 'Written offline' });
    expect(() => sync(ipad, 'ipad')).toThrow('offline');
    expect(ipad.pendingCount()).toBe(1);
    expect(val(ipad, 'tasks', 't1', 'title')).toBe('Written offline'); // still readable and editable locally
    ipad.put('tasks', 't1', { title: 'Edited again offline' });
    net.ipad.online = true;
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    expect(val(iphone, 'tasks', 't1', 'title')).toBe('Edited again offline');
    expect(ipad.pendingCount()).toBe(0);
  });

  it('simultaneous edits to different fields both survive', () => {
    const { ipad, iphone, sync } = fixture();
    ipad.put('tasks', 't1', { title: 'Base', essential: false });
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    ipad.put('tasks', 't1', { title: 'Renamed on iPad' });
    iphone.put('tasks', 't1', { essential: true });
    const c1 = sync(ipad, 'ipad');
    const c2 = sync(iphone, 'iphone');
    sync(ipad, 'ipad');
    expect(c1.conflicts).toHaveLength(0);
    expect(c2.conflicts).toHaveLength(0); // different fields: no conflict
    for (const r of [ipad, iphone]) {
      expect(val(r, 'tasks', 't1', 'title')).toBe('Renamed on iPad');
      expect(val(r, 'tasks', 't1', 'essential')).toBe(true);
    }
  });

  it('simultaneous edits to the same field resolve the same way on both devices and report the conflict', () => {
    const { ipad, iphone, sync } = fixture();
    ipad.put('tasks', 't1', { title: 'Base' });
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    ipad.put('tasks', 't1', { title: 'iPad wins?' });
    iphone.put('tasks', 't1', { title: 'iPhone wins?' }); // written later by the shared clock ordering
    sync(ipad, 'ipad');
    const onPhone = sync(iphone, 'iphone');
    sync(ipad, 'ipad');
    expect(val(ipad, 'tasks', 't1', 'title')).toBe(val(iphone, 'tasks', 't1', 'title'));
    expect(onPhone.conflicts).toHaveLength(1);
    expect(onPhone.conflicts[0]).toMatchObject({ field: 'title' });
    expect([onPhone.conflicts[0].kept, onPhone.conflicts[0].lost].sort()).toEqual(['iPad wins?', 'iPhone wins?']);
    // The losing value is not silently dropped: it is reported for review.
    expect(iphone.conflicts.length + ipad.conflicts.length).toBeGreaterThanOrEqual(1);
  });

  it('an exact tie is broken by device id, identically everywhere', () => {
    const a: SyncDoc = { collection: 'tasks', id: 'x', deleted: null, fields: { title: { v: 'from-a', t: { wall: 5, counter: 0, node: 'a' } } } };
    const b: SyncDoc = { collection: 'tasks', id: 'x', deleted: null, fields: { title: { v: 'from-b', t: { wall: 5, counter: 0, node: 'b' } } } };
    expect(mergeDoc(a, b).fields.title.v).toBe('from-b');
    expect(mergeDoc(b, a).fields.title.v).toBe('from-b');
  });

  it('merging is idempotent, commutative and tolerant of duplicates and reordering', () => {
    const base = (v: string, wall: number, node: string): SyncDoc => ({ collection: 'tasks', id: 'x', deleted: null, fields: { title: { v, t: { wall, counter: 0, node } } } });
    const d1 = base('one', 1, 'a');
    const d2 = base('two', 2, 'b');
    const d3 = base('three', 3, 'a');
    const orders = [[d1, d2, d3], [d3, d2, d1], [d2, d3, d1, d3, d2, d1]];
    for (const order of orders) {
      const merged = order.reduce((acc, d) => mergeDoc(acc, d));
      expect(merged.fields.title.v).toBe('three');
    }
  });

  it('deleting after the other device edited removes the item on both', () => {
    const { ipad, iphone, sync } = fixture();
    ipad.put('tasks', 't1', { title: 'Doomed' });
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    iphone.put('tasks', 't1', { title: 'Edited on phone' });
    sync(iphone, 'iphone');
    sync(ipad, 'ipad');
    ipad.remove('tasks', 't1'); // later than every edit
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    for (const r of [ipad, iphone]) expect(r.visibleDocs().find((d) => d.id === 't1')).toBeUndefined();
    ipad.put('tasks', 't1', { title: 'Back again' }); // a write after the tombstone restores it
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    expect(iphone.visibleDocs().find((d) => d.id === 't1')?.values.title).toBe('Back again');
  });

  it('replaying the same push twice changes nothing', () => {
    const { server, token, ipad, iphone, sync } = fixture();
    ipad.put('tasks', 't1', { title: 'Once' });
    const pending = ipad.pendingDocs();
    server.push(token, pending);
    server.push(token, pending);
    server.push(token, pending);
    sync(iphone, 'iphone');
    expect(iphone.visibleDocs().filter((d) => d.collection === 'tasks')).toHaveLength(1);
  });
});

describe('owner isolation and deletion (mock only, not a vendor proof)', () => {
  it('one owner never receives another owner\'s documents', () => {
    const server = new MockServer();
    const a = server.signIn('owner-a');
    const b = server.signIn('owner-b');
    const ra = new Replica('a-dev');
    const rb = new Replica('b-dev');
    const net = { online: true };
    ra.put('checkins', '2027-01-11', { mood: 2 });
    syncOnce(ra, server, a, net);
    rb.put('tasks', 'b1', { title: 'B task' });
    syncOnce(rb, server, b, net);
    expect(rb.visibleDocs().some((d) => d.collection === 'checkins')).toBe(false);
    expect(ra.visibleDocs().some((d) => d.id === 'b1')).toBe(false);
  });

  it('an unknown or signed-out token is refused', () => {
    const server = new MockServer();
    const token = server.signIn('owner');
    expect(() => server.pull('forged', 0)).toThrow('unauthorized');
    expect(() => server.push('forged', [])).toThrow('unauthorized');
    server.signOut(token);
    expect(() => server.pull(token, 0)).toThrow('unauthorized');
  });

  it('owner deletion removes every stored document and invalidates the token', () => {
    const server = new MockServer();
    const token = server.signIn('owner');
    const r = new Replica('dev');
    r.put('tasks', 't1', { title: 'x' });
    r.put('tasks', 't2', { title: 'y' });
    syncOnce(r, server, token, { online: true });
    expect(server.countFor('owner')).toBe(2);
    server.deleteAccountData(token);
    expect(server.countFor('owner')).toBe(0);
    expect(() => server.pull(token, 0)).toThrow('unauthorized');
  });
});

describe('app state through sync', () => {
  const normalise = (s: AppState) => ({
    tasks: [...s.tasks].sort((a, b) => a.id.localeCompare(b.id)),
    instances: [...s.instances].sort((a, b) => a.id.localeCompare(b.id)),
    bills: [...s.bills].sort((a, b) => a.id.localeCompare(b.id)),
    topThree: s.topThree,
  });

  it('the whole seeded state reaches a second device unchanged', () => {
    const { ipad, iphone, sync } = fixture();
    const state = seedState(D, TZ);
    recordChange(ipad, null, state);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    const copy = stateFromReplica(seedState(D, TZ), iphone);
    expect(normalise(copy)).toEqual(normalise(state));
    expect(docsFromState(copy).length).toBe(docsFromState(state).length);
  });

  it('both devices opening the same new day offline does not double-count a postponement or duplicate anything', () => {
    const { ipad, iphone, sync } = fixture();
    const start = seedState(D, TZ);
    recordChange(ipad, null, start);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    const tomorrow = addDays(D, 1);
    const onIpad = openDay(start, tomorrow, 1);
    const onIphone = openDay(start, tomorrow, 2);
    recordChange(ipad, start, onIpad);
    recordChange(iphone, start, onIphone);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    sync(ipad, 'ipad');
    const merged = stateFromReplica(start, ipad);
    const t1 = merged.tasks.find((t) => t.id === 't1')!;
    expect(t1.postponeCount).toBe(1);
    expect(t1.scheduledDay).toBe(tomorrow);
    const ids = merged.instances.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(merged.tasks.length).toBe(start.tasks.length);
    expect(normalise(stateFromReplica(start, iphone))).toEqual(normalise(merged));
  });

  it('completing a task on one device and adding one on another keeps both', () => {
    const { ipad, iphone, sync } = fixture();
    const start = seedState(D, TZ);
    recordChange(ipad, null, start);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    const a = completeTask(start, 't1', D);
    const b = addTask(start, newTask({ id: 'new1', title: 'Added on phone', createdDay: D }));
    recordChange(ipad, start, a);
    recordChange(iphone, start, b);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    sync(ipad, 'ipad');
    const merged = stateFromReplica(start, ipad);
    expect(merged.tasks.find((t) => t.id === 't1')!.status).toBe('done');
    expect(merged.tasks.some((t) => t.id === 'new1')).toBe(true);
  });

  it('known limitation: reordering the same top three on two devices resolves by last write and reports a conflict', () => {
    const { ipad, iphone, sync } = fixture();
    const start = seedState(D, TZ);
    recordChange(ipad, null, start);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    recordChange(ipad, start, setTopThree(start, D, ['t3', 't2', 't1']));
    recordChange(iphone, start, setTopThree(start, D, ['t2', 't1', 't3']));
    sync(ipad, 'ipad');
    const onPhone = sync(iphone, 'iphone');
    sync(ipad, 'ipad');
    expect(onPhone.conflicts.some((c) => c.key === `topThree/${D}`)).toBe(true);
    expect(stateFromReplica(start, ipad).topThree[D]).toEqual(stateFromReplica(start, iphone).topThree[D]);
  });

  it('the audit log is device-local and is not synced', () => {
    const docs = docsFromState(seedState(D, TZ));
    expect(docs.some((d) => d.collection === 'audit')).toBe(false);
  });
});

describe('planner pages through sync', () => {
  const sync2 = () => {
    const f = fixture();
    const state = seedState(D, TZ);
    recordChange(f.ipad, null, state);
    f.sync(f.ipad, 'ipad');
    f.sync(f.iphone, 'iphone');
    return { ...f, state };
  };

  it('the seeded planner (blocks, routines, checklist, journal, habits, day pages) reaches the second device', () => {
    const { iphone, state } = sync2();
    const copy = stateFromReplica(seedState(D, TZ), iphone);
    for (const k of ['blocks', 'routines', 'checklist', 'journal', 'habits', 'dayPages', 'habitLog'] as const) {
      expect(copy[k], k).toEqual(state[k]);
    }
  });

  it('household items and wake/bed settings reach the second device', () => {
    const { ipad, iphone, net, sync, state } = sync2();
    const a = setWakeBed(addChecklistItem(state, { id: 'hh1', day: D, title: 'Dishes', area: 'household' }), 960, 480, 1);
    recordChange(ipad, state, a);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    void net;
    const copy = stateFromReplica(seedState(D, TZ), iphone);
    expect(copy.checklist.find((c) => c.id === 'hh1')?.area).toBe('household');
    expect(copy.settings.wakeMinutes).toBe(960);
    expect(copy.settings.bedMinutes).toBe(480);
  });

  it('offline planner edits on both devices queue, merge and both survive', () => {
    const { ipad, iphone, net, sync, state } = sync2();
    net.ipad.online = false;
    net.iphone.online = false;
    const a = toggleSelfCare(state, D, 'hydrate');
    recordChange(ipad, state, a);
    const b = setMeal(state, D, 'lunch', 'Salad');
    recordChange(iphone, state, b);
    expect(() => sync(ipad, 'ipad')).toThrow('offline');
    expect(() => sync(iphone, 'iphone')).toThrow('offline');
    expect(ipad.pendingCount()).toBeGreaterThan(0);
    expect(iphone.pendingCount()).toBeGreaterThan(0);
    net.ipad.online = true;
    net.iphone.online = true;
    for (let i = 0; i < 2; i++) { sync(ipad, 'ipad'); sync(iphone, 'iphone'); }
    for (const r of [ipad, iphone]) {
      const page = stateFromReplica(seedState(D, TZ), r).dayPages[D];
      // Self-care is one field and lunch another field of the same page: nothing is lost.
      expect(page.selfCare).toContain('hydrate');
      expect(page.meals.lunch).toBe('Salad');
    }
  });

  it('a page one device created, then edited on both devices at once in different fields, keeps both edits', () => {
    const { ipad, iphone, sync, state } = sync2();
    const created = toggleSelfCare(state, D, 'hydrate');
    recordChange(iphone, state, created);
    sync(iphone, 'iphone'); sync(ipad, 'ipad');
    const ipadState = stateFromReplica(seedState(D, TZ), ipad);
    const phoneState = stateFromReplica(seedState(D, TZ), iphone);
    // Both devices now edit different fields of that page before either syncs.
    const a = toggleSelfCare(ipadState, D, 'move');
    const b = setMeal(phoneState, D, 'dinner', 'Pasta');
    recordChange(ipad, ipadState, a);
    recordChange(iphone, phoneState, b);
    for (let i = 0; i < 2; i++) { sync(ipad, 'ipad'); sync(iphone, 'iphone'); }
    for (const r of [ipad, iphone]) {
      const page = stateFromReplica(seedState(D, TZ), r).dayPages[D];
      expect(page.selfCare).toContain('move');
      expect(page.meals.dinner).toBe('Pasta');
    }
  });

  it('deleting a journal entry on one device removes it on the other', () => {
    const { ipad, iphone, sync, state } = sync2();
    const id = state.journal[0].id;
    recordChange(ipad, state, deleteJournalEntry(state, id));
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    expect(stateFromReplica(seedState(D, TZ), iphone).journal.some((j) => j.id === id)).toBe(false);
  });

  it('typed notes and handwriting both reach the other device', () => {
    const { ipad, iphone, sync, state } = sync2();
    let next = setPageNote(state, 'd:2027-01-11', 'typed note');
    next = addStroke(next, 'd:2027-01-11', { c: 'ink', w: 2, p: [1, 1, 60, 60, 120, 120] }, 1000).state;
    recordChange(ipad, state, next);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    const copy = stateFromReplica(seedState(D, TZ), iphone);
    expect(copy.pageNotes['d:2027-01-11']).toBe('typed note');
    expect(copy.ink['d:2027-01-11'].strokes).toHaveLength(1);
    expect(copy.ink['d:2027-01-11'].strokes[0].p).toEqual(next.ink['d:2027-01-11'].strokes[0].p);
  });

  it('handwriting written on both devices at the same time, offline, is merged in drawing order', () => {
    const { ipad, iphone, net, sync, state } = sync2();
    net.ipad.online = false;
    net.iphone.online = false;
    const a = addStroke(state, 'j:x', { c: 'ink', w: 2, p: [10, 10, 80, 80], id: 'a1', o: 2000 }).state;
    const b = addStroke(state, 'j:x', { c: 'accent', w: 1, p: [200, 200, 260, 260], id: 'b1', o: 1000 }).state;
    recordChange(ipad, state, a);
    recordChange(iphone, state, b);
    expect(() => sync(ipad, 'ipad')).toThrow('offline');
    net.ipad.online = true;
    net.iphone.online = true;
    for (let i = 0; i < 2; i++) { sync(ipad, 'ipad'); sync(iphone, 'iphone'); }
    for (const r of [ipad, iphone]) {
      const page = stateFromReplica(seedState(D, TZ), r).ink['j:x'];
      expect(page.strokes.map((s) => s.id)).toEqual(['b1', 'a1']);
    }
  });

  it('erasing, undoing and clearing handwriting remove it on the other device, and unchanged pages are not rebuilt', () => {
    const { ipad, iphone, sync, state } = sync2();
    let s1 = addStroke(state, 'w:x', { c: 'ink', w: 2, p: [10, 10, 80, 80], id: 's1', o: 1 }).state;
    s1 = addStroke(s1, 'w:x', { c: 'ink', w: 2, p: [300, 10, 380, 80], id: 's2', o: 2 }).state;
    recordChange(ipad, state, s1);
    sync(ipad, 'ipad'); sync(iphone, 'iphone');
    const first = stateFromReplica(seedState(D, TZ), iphone);
    expect(first.ink['w:x'].strokes).toHaveLength(2);
    // A second read of the same data keeps the same objects, so the writing surface has nothing to repaint.
    const again = applyDocsToState(first, docsFromState(first));
    expect(again.ink['w:x']).toBe(first.ink['w:x']);
    const s2 = eraseAt(s1, 'w:x', 300, 10, 10);
    recordChange(ipad, s1, s2);
    sync(ipad, 'ipad'); sync(iphone, 'iphone');
    expect(stateFromReplica(seedState(D, TZ), iphone).ink['w:x'].strokes.map((s) => s.id)).toEqual(['s1']);
    const s3 = clearInk(s2, 'w:x');
    recordChange(ipad, s2, s3);
    sync(ipad, 'ipad'); sync(iphone, 'iphone');
    expect(stateFromReplica(seedState(D, TZ), iphone).ink['w:x']).toBeUndefined();
  });

  it('a second account never receives the first account\'s planner pages', () => {
    const { server, state } = sync2();
    const other = server.signIn('owner-b');
    const rb = new Replica('b-dev');
    syncOnce(rb, server, other, { online: true });
    expect(docsFromState(stateFromReplica(seedState(D, TZ), rb)).length).toBeGreaterThan(0); // seeded defaults only
    expect(rb.visibleDocs().some((d) => ['journal', 'dayPages', 'blocks'].includes(d.collection))).toBe(false);
    expect(state.journal.length).toBeGreaterThan(0);
  });

  it('restoring a backup then recording the change overwrites the other device without losing the backup content', () => {
    const { ipad, iphone, sync, state } = sync2();
    const restored = { ...state, journal: state.journal.slice(0, 1) };
    recordChange(ipad, state, restored);
    sync(ipad, 'ipad');
    sync(iphone, 'iphone');
    expect(stateFromReplica(seedState(D, TZ), iphone).journal).toHaveLength(1);
  });
});
