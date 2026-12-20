import { seedState } from '../../src/domain/fixtures';
import { setMode } from '../../src/domain/settings';
import { setInstanceStatus, scoreItemsForDay, isScoredDay } from '../../src/domain/commitments';
import { openDay } from '../../src/domain/rollover';
import { scoreItems } from '../../src/domain/score';
import { PANEL_PLANS, visibleEvents } from '../../src/domain/modes';

const TZ = 'America/New_York';
const D = '2027-01-11'; // Monday

describe('operating modes', () => {
  it('switching modes never changes stored data', () => {
    const s = seedState(D, TZ);
    for (const m of ['recovery', 'essential', 'executive'] as const) {
      const t = setMode(s, m, D, 1);
      expect(t.tasks).toEqual(s.tasks);
      expect(t.bills).toEqual(s.bills);
      expect(t.events).toEqual(s.events);
      expect(t.instances).toEqual(s.instances);
      expect(t.topThree).toEqual(s.topThree);
    }
  });

  it('Recovery shows only urgent items and appointments in the agenda', () => {
    const s = seedState(D, TZ);
    const titles = (m: 'executive' | 'essential' | 'recovery') => visibleEvents(s.events, m).map((e) => e.title);
    expect(titles('executive')).toHaveLength(4);
    expect(titles('essential')).not.toContain('Sample study session'); // soft commitments hidden
    expect(titles('recovery').sort()).toEqual(['Sample dentist check-up', 'Sample timesheet due']);
  });

  it('Recovery collapses the brain dump and narrows the bill window', () => {
    expect(PANEL_PLANS.recovery.brainDumpCollapsed).toBe(true);
    expect(PANEL_PLANS.recovery.billWindowDays).toBeLessThan(PANEL_PLANS.essential.billWindowDays);
    expect(PANEL_PLANS.essential.billWindowDays).toBeLessThan(PANEL_PLANS.executive.billWindowDays);
  });

  it('Essential mode drops Executive-only commitments from the denominator instead of failing them', () => {
    let s = seedState(D, TZ);
    const exec = scoreItems(scoreItemsForDay(s, D), s.settings.weights);
    expect(exec.score).toBe(0);
    s = setMode(s, 'essential', D, 1);
    const ess = scoreItems(scoreItemsForDay(s, D), s.settings.weights);
    expect(ess.denominator).toBeLessThan(exec.denominator);
    s = setMode(s, 'executive', D, 2);
    expect(scoreItems(scoreItemsForDay(s, D), s.settings.weights).denominator).toBe(exec.denominator); // data intact
  });

  it('Recovery days are not scored, whatever is done or left undone, and switching back restores scoring', () => {
    let s = seedState(D, TZ);
    s = setMode(s, 'recovery', D, 1);
    expect(isScoredDay(s, D)).toBe(false);
    let r = scoreItems(scoreItemsForDay(s, D), s.settings.weights);
    expect(r.score).toBeNull();
    expect(r.level).toBeNull();
    for (const id of ['c-bills', 'c-winddown', 'c-water', 'c-meal']) s = setInstanceStatus(s, `${id}:${D}`, 'done');
    r = scoreItems(scoreItemsForDay(s, D), s.settings.weights);
    expect(r.score).toBeNull(); // still unscored, not 100 and not 0
    s = setMode(s, 'executive', D, 2);
    expect(isScoredDay(s, D)).toBe(true);
    expect(scoreItems(scoreItemsForDay(s, D), s.settings.weights).score).toBeGreaterThan(0); // the completed items count again
  });

  it('a past day that was a Recovery day stays unscored even after the mode changes', () => {
    let s = seedState(D, TZ);
    s = setMode(s, 'recovery', D, 1);
    s = openDay(s, '2027-01-12', 5);
    s = setMode(s, 'executive', '2027-01-12', 6);
    expect(scoreItems(scoreItemsForDay(s, D), s.settings.weights).score).toBeNull();
  });

  it('excused and opted-out commitments are excluded from the denominator', () => {
    let s = seedState(D, TZ);
    const before = scoreItems(scoreItemsForDay(s, D), s.settings.weights).denominator;
    s = setInstanceStatus(s, `c-reset:${D}`, 'excused');
    s = setInstanceStatus(s, `c-study:${D}`, 'optedOut'); // Monday: study is Mon/Wed/Fri, so it exists
    const after = scoreItems(scoreItemsForDay(s, D), s.settings.weights).denominator;
    expect(after).toBe(before - 2);
  });

  it('weekday schedules apply: no study block on a Tuesday', () => {
    const tue = seedState('2027-01-12', TZ);
    expect(tue.instances.some((i) => i.commitmentId === 'c-study')).toBe(false);
    expect(seedState(D, TZ).instances.some((i) => i.commitmentId === 'c-study')).toBe(true);
  });
});

import { agendaFor } from '../../src/domain/modes';
import { updateFinance } from '../../src/domain/finance';

describe('agenda by HER day', () => {
  const D = '2027-01-11';
  it('lists events on the day they start, earliest first, filtered by mode', () => {
    const s = seedState(D, 'America/New_York');
    expect(agendaFor(s, D).map((e) => e.id)).toEqual(['e2', 'e4', 'e3', 'e1']);
    const rec = { ...s, settings: { ...s.settings, mode: 'recovery' as const }, dayModes: { [D]: 'recovery' as const } };
    expect(agendaFor(rec, D).map((e) => e.id)).toEqual(['e2', 'e3']);
    expect(agendaFor(s, '2027-01-12')).toEqual([]); // the night shift stays on the day it began
  });
});

describe('finance inputs', () => {
  it('rejects negative and non-numeric amounts, accepts blank', () => {
    const s = seedState('2027-01-11', 'America/New_York');
    expect(updateFinance(s, { availableCents: -5 })).toBe(s);
    expect(updateFinance(s, { availableCents: NaN })).toBe(s);
    expect(updateFinance(s, { paydayDay: 'soon' })).toBe(s);
    expect(updateFinance(s, { availableCents: null }).finance.availableCents).toBeNull();
  });
});
