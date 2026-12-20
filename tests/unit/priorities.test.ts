import { seedState } from '../../src/domain/fixtures';
import { addToTopThree, moveInTopThree, removeFromTopThree, setTopThree, topThreeView, topThreeIsFull, newTask, addTask, archiveTask } from '../../src/domain/tasks';
import { setMode } from '../../src/domain/settings';
import { IndexedDbAdapter, MemoryAdapter } from '../../src/data/storage';

const TZ = 'America/New_York';
const D = '2027-01-11';
const ids = (s: ReturnType<typeof seedState>) => topThreeView(s, D).map((t) => t.id);

describe('top three', () => {
  it('reorders with move up and move down', () => {
    let s = seedState(D, TZ);
    expect(ids(s)).toEqual(['t1', 't2', 't3']);
    s = moveInTopThree(s, D, 't3', -1);
    expect(ids(s)).toEqual(['t1', 't3', 't2']);
    s = moveInTopThree(s, D, 't1', 1);
    expect(ids(s)).toEqual(['t3', 't1', 't2']);
    // Edges are no-ops.
    expect(ids(moveInTopThree(s, D, 't3', -1))).toEqual(['t3', 't1', 't2']);
    expect(ids(moveInTopThree(s, D, 't2', 1))).toEqual(['t3', 't1', 't2']);
  });

  it('never holds more than three, and ignores duplicates and unknown ids', () => {
    let s = seedState(D, TZ);
    expect(topThreeIsFull(s, D)).toBe(true);
    s = addToTopThree(s, D, 't4');
    expect(ids(s)).toEqual(['t1', 't2', 't3']);
    s = setTopThree(s, D, ['t1', 't1', 'nope', 't2', 't3', 't4', 't5']);
    expect(ids(s)).toEqual(['t1', 't2', 't3']);
  });

  it('removing frees a slot, and archived tasks drop out', () => {
    let s = seedState(D, TZ);
    s = removeFromTopThree(s, D, 't2');
    expect(ids(s)).toEqual(['t1', 't3']);
    s = addToTopThree(s, D, 't4');
    expect(ids(s)).toEqual(['t1', 't3', 't4']);
    s = archiveTask(s, 't1');
    expect(ids(s)).toEqual(['t3', 't4']);
  });

  it('persists order through the memory adapter and the browser database adapter', async () => {
    let s = seedState(D, TZ);
    s = moveInTopThree(s, D, 't3', -1);
    s = addTask(s, newTask({ id: 'x', title: 'Added later', createdDay: D }));
    for (const adapter of [new MemoryAdapter(), new IndexedDbAdapter('test-db-' + Math.random())]) {
      await adapter.save(s);
      const loaded = await adapter.load();
      expect(loaded).toEqual(s);
      expect(ids(loaded!)).toEqual(['t1', 't3', 't2']);
      await adapter.clear();
      expect(await adapter.load()).toBeNull();
    }
  });

  it('Recovery mode shows only recovery-ok tasks, keeps the rest stored, and restores them after', () => {
    let s = seedState(D, TZ);
    const stored = s.topThree[D];
    s = setMode(s, 'recovery', D, 1);
    expect(ids(s)).toEqual(['t1', 't2']); // t3 is not marked recovery-ok
    expect(s.topThree[D]).toEqual(stored);
    s = setMode(s, 'executive', D, 2);
    expect(ids(s)).toEqual(['t1', 't2', 't3']);
  });

  it('reordering in Recovery does not disturb hidden items', () => {
    let s = setMode(seedState(D, TZ), 'recovery', D, 1);
    s = moveInTopThree(s, D, 't2', -1);
    expect(ids(s)).toEqual(['t2', 't1']);
    expect(s.topThree[D]).toEqual(['t2', 't1', 't3']);
  });
});
