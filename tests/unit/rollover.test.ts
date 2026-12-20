import { openDay } from '../../src/domain/rollover';
import { seedState } from '../../src/domain/fixtures';
import { addTask, newTask, rescheduleTask, setTopThree, completeTask, keepTask, breakDownTask, reviewQueue } from '../../src/domain/tasks';
import { ensureInstances, setInstanceStatus, closeDay, scoreItemsForDay } from '../../src/domain/commitments';
import { emptyState } from '../../src/domain/state';
import { scoreItems } from '../../src/domain/score';
import { addDays } from '../../src/domain/time';
import type { AppState } from '../../src/domain/types';

const TZ = 'America/New_York';
const D0 = '2027-01-11';
const T = (day: string) => Date.parse(day + 'T12:00:00Z');

function base(): AppState {
  let s = emptyState(TZ);
  s = { ...s, templates: seedState(D0, TZ).templates };
  s = { ...s, settings: { ...s.settings, lastRolloverDay: D0 } };
  s = ensureInstances(s, D0);
  s = addTask(s, newTask({ id: 'e1', title: 'Essential one', essential: true, scheduledDay: D0, createdDay: D0, recoveryOk: true }));
  s = addTask(s, newTask({ id: 'e2', title: 'Essential two', essential: true, scheduledDay: D0, createdDay: D0 }));
  s = addTask(s, newTask({ id: 'o1', title: 'Optional one', essential: false, scheduledDay: D0, createdDay: D0 }));
  s = addTask(s, newTask({ id: 'f1', title: 'Future task', essential: false, scheduledDay: addDays(D0, 20), createdDay: D0 }));
  return s;
}

describe('rollover and missed days', () => {
  it('rolls essential tasks forward once and returns optional ones to the master list', () => {
    const next = openDay(base(), addDays(D0, 1), T(D0));
    const get = (id: string) => next.tasks.find((t) => t.id === id)!;
    expect(get('e1').scheduledDay).toBe(addDays(D0, 1));
    expect(get('e1').postponeCount).toBe(1);
    expect(get('o1').scheduledDay).toBeNull();
    expect(get('o1').postponeCount).toBe(0);
    expect(get('f1').scheduledDay).toBe(addDays(D0, 20)); // future tasks untouched
  });

  it('missing ten days creates no duplicate tasks and counts one postponement', () => {
    const before = base();
    const today = addDays(D0, 11);
    const next = openDay(before, today, T(today));
    expect(next.tasks).toHaveLength(before.tasks.length);
    expect(new Set(next.tasks.map((t) => t.id)).size).toBe(before.tasks.length);
    expect(next.tasks.find((t) => t.id === 'e1')!.postponeCount).toBe(1);
  });

  it('is idempotent: opening the same day again changes nothing', () => {
    const today = addDays(D0, 3);
    const once = openDay(base(), today, T(today));
    const twice = openDay(once, today, T(today) + 1000);
    expect(twice.tasks).toEqual(once.tasks);
    expect(twice.instances).toEqual(once.instances);
    expect(twice.audit).toHaveLength(once.audit.length);
  });

  it('creates only today\'s commitment instances and never back-fills the missed days', () => {
    const today = addDays(D0, 5);
    const next = openDay(base(), today, T(today));
    const days = new Set(next.instances.map((i) => i.day));
    expect([...days].sort()).toEqual([D0, today].sort());
    const ids = next.instances.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a day with no activity is "no data", not "missed"', () => {
    const next = openDay(base(), addDays(D0, 4), T(D0));
    const old = next.instances.filter((i) => i.day === D0);
    expect(old.every((i) => i.status === 'noData')).toBe(true);
    expect(scoreItems(scoreItemsForDay(next, D0), next.settings.weights).score).toBeNull();
  });

  it('a day with activity marks the rest as missed', () => {
    let s = base();
    s = setInstanceStatus(s, `c-bills:${D0}`, 'done');
    const next = openDay(s, addDays(D0, 1), T(D0));
    const old = next.instances.filter((i) => i.day === D0);
    expect(old.find((i) => i.id === `c-bills:${D0}`)!.status).toBe('done');
    expect(old.filter((i) => i.id !== `c-bills:${D0}` && i.commitmentId !== 'c-project' && i.commitmentId !== 'c-study').every((i) => i.status === 'missed')).toBe(true);
  });

  it('two devices opening the same day produce identical ids (no duplicate instances)', () => {
    const a = openDay(base(), addDays(D0, 1), T(D0));
    const b = openDay(base(), addDays(D0, 1), T(D0) + 5000);
    expect(a.instances.map((i) => i.id).sort()).toEqual(b.instances.map((i) => i.id).sort());
  });

  it('does not roll tasks forward when the clock moves backwards', () => {
    const s = { ...base(), settings: { ...base().settings, lastRolloverDay: addDays(D0, 5) } };
    const next = openDay(s, D0, T(D0));
    expect(next.tasks.find((t) => t.id === 'e1')!.scheduledDay).toBe(D0);
    expect(next.settings.lastRolloverDay).toBe(addDays(D0, 5));
  });

  it('carries unfinished essential top-three tasks into today while there is room', () => {
    let s = base();
    s = setTopThree(s, D0, ['e1', 'o1', 'e2']);
    s = completeTask(s, 'e2', D0);
    const next = openDay(s, addDays(D0, 1), T(D0));
    expect(next.topThree[addDays(D0, 1)]).toEqual(['e1']);
  });

  it('flags a task for review on the third postponement (configurable threshold)', () => {
    let s = base();
    let day = D0;
    for (let i = 0; i < 3; i++) {
      day = addDays(day, 1);
      s = openDay(s, day, T(day));
    }
    const t = s.tasks.find((x) => x.id === 'e1')!;
    expect(t.postponeCount).toBe(3);
    expect(t.needsReview).toBe(true);
    expect(reviewQueue(s).map((x) => x.id)).toContain('e1');
    expect(s.tasks.find((x) => x.id === 'e2')!.needsReview).toBe(true);
  });

  it('manual rescheduling also counts, and "keep going" clears the prompt', () => {
    let s = base();
    s = rescheduleTask(s, 'e1', addDays(D0, 2));
    s = rescheduleTask(s, 'e1', addDays(D0, 3));
    s = rescheduleTask(s, 'e1', addDays(D0, 4));
    expect(s.tasks.find((t) => t.id === 'e1')!.needsReview).toBe(true);
    s = keepTask(s, 'e1');
    expect(s.tasks.find((t) => t.id === 'e1')!.needsReview).toBe(false);
    expect(s.tasks.find((t) => t.id === 'e1')!.postponeCount).toBe(0);
  });

  it('breaking a task down archives it and creates steps on the same day', () => {
    const s = breakDownTask(base(), 'e1', [{ id: 's1', title: 'Step A' }, { id: 's2', title: 'Step B' }, { id: 's3', title: '  ' }], D0);
    expect(s.tasks.find((t) => t.id === 'e1')!.status).toBe('archived');
    const steps = s.tasks.filter((t) => t.parentId === 'e1');
    expect(steps.map((t) => t.title)).toEqual(['Step A', 'Step B']);
    expect(steps.every((t) => t.scheduledDay === D0 && t.essential)).toBe(true);
  });

  it('closeDay on a finished day with nothing pending does nothing', () => {
    const s = base();
    const closed = closeDay(closeDay(s, D0), D0);
    expect(closed.instances.filter((i) => i.status === 'pending')).toHaveLength(0);
  });
});
