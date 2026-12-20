import { scoreItems, levelFor, roundHalfUp, type ScoreItem } from '../../src/domain/score';
import { DEFAULT_WEIGHTS } from '../../src/domain/state';
import type { Category } from '../../src/domain/types';

const items = (category: Category, done: number, missed: number, extra: Partial<Record<ScoreItem['status'], number>> = {}): ScoreItem[] => [
  ...Array(done).fill({ category, status: 'done' }),
  ...Array(missed).fill({ category, status: 'missed' }),
  ...Object.entries(extra).flatMap(([status, n]) => Array(n).fill({ category, status })),
];

describe('commitment score', () => {
  it('returns unscored (null), never zero, when nothing is eligible', () => {
    expect(scoreItems([], DEFAULT_WEIGHTS)).toMatchObject({ score: null, displayed: null, level: null });
    const r = scoreItems(items('finance', 0, 0, { excused: 2, optedOut: 1, noData: 3, notApplicable: 1 }), DEFAULT_WEIGHTS);
    expect(r.score).toBeNull();
  });

  it('excused, opted-out, no-data and not-applicable items do not lower the score', () => {
    const clean = scoreItems(items('finance', 3, 0), DEFAULT_WEIGHTS);
    const withExcluded = scoreItems(items('finance', 3, 0, { excused: 4, optedOut: 2, noData: 5, notApplicable: 3 }), DEFAULT_WEIGHTS);
    expect(withExcluded.score).toBe(100);
    expect(withExcluded.score).toBe(clean.score);
    expect(withExcluded.numerator).toBe(3);
    expect(withExcluded.denominator).toBe(3);
  });

  it('a missed item counts against the score; a pending item is not yet complete', () => {
    expect(scoreItems(items('finance', 1, 1), DEFAULT_WEIGHTS).score).toBe(50);
    expect(scoreItems(items('finance', 1, 0, { pending: 1 }), DEFAULT_WEIGHTS).score).toBe(50);
  });

  it('weights only categories that have eligible commitments (renormalized)', () => {
    // finance 25 at 100%, consistency 25 at 0%, nothing else eligible: (25*1 + 25*0) / 50 = 50
    const r = scoreItems([...items('finance', 2, 0), ...items('consistency', 0, 2)], DEFAULT_WEIGHTS);
    expect(r.score).toBe(50);
    expect(r.omitted).toEqual(['responsibilities', 'projects', 'selfcare', 'education']);
    // Adding an excused-only category must not change anything and must be listed as omitted.
    const r2 = scoreItems([...items('finance', 2, 0), ...items('consistency', 0, 2), ...items('education', 0, 0, { excused: 3 })], DEFAULT_WEIGHTS);
    expect(r2.score).toBe(50);
    expect(r2.omitted).toContain('education');
  });

  it('uses the default weights 25/25/20/15/10/5', () => {
    const all: ScoreItem[] = (Object.keys(DEFAULT_WEIGHTS) as Category[]).flatMap((c) => items(c, 1, 0));
    expect(scoreItems(all, DEFAULT_WEIGHTS).score).toBe(100);
    const half = (Object.keys(DEFAULT_WEIGHTS) as Category[]).flatMap((c) => (c === 'finance' ? items(c, 0, 1) : items(c, 1, 0)));
    expect(scoreItems(half, DEFAULT_WEIGHTS).score).toBe(75); // finance's 25 points lost
  });

  it('honours custom weights, including a zero weight', () => {
    const w = { ...DEFAULT_WEIGHTS, finance: 0, consistency: 50 };
    const r = scoreItems([...items('finance', 0, 5), ...items('consistency', 1, 0)], w);
    expect(r.score).toBe(100);
    expect(r.omitted).toContain('finance');
  });

  it('shows numerator and denominator', () => {
    const r = scoreItems([...items('finance', 2, 1), ...items('selfcare', 1, 0)], DEFAULT_WEIGHTS);
    expect([r.numerator, r.denominator]).toEqual([3, 4]);
  });
});

describe('performance levels and rounding at the boundaries', () => {
  it('maps whole numbers to levels', () => {
    const cases: [number, string][] = [[100, 'Executive'], [95, 'Executive'], [94, 'Thriving'], [80, 'Thriving'], [79, 'Progressing'], [70, 'Progressing'], [69, 'Rebuilding'], [60, 'Rebuilding'], [59, 'Reset and Recover'], [0, 'Reset and Recover']];
    for (const [n, level] of cases) expect(levelFor(n)).toBe(level);
  });

  it('rounds half up and takes the level from the displayed number', () => {
    // 189 of 200 = 94.5 exactly: displays 95 and is Executive.
    const exact = scoreItems(items('finance', 189, 11), DEFAULT_WEIGHTS);
    expect(exact.score).toBe(94.5);
    expect(exact.displayed).toBe(95);
    expect(exact.level).toBe('Executive');
    // 188.9 of 200 is not constructible; use 1889 of 2000 = 94.45: displays 94, Thriving.
    const below = scoreItems(items('finance', 1889, 111), DEFAULT_WEIGHTS);
    expect(below.displayed).toBe(94);
    expect(below.level).toBe('Thriving');
    // 159 of 200 = 79.5 -> 80 Thriving; 139 of 200 = 69.5 -> 70 Progressing; 119 of 200 = 59.5 -> 60 Rebuilding.
    expect(scoreItems(items('finance', 159, 41), DEFAULT_WEIGHTS)).toMatchObject({ displayed: 80, level: 'Thriving' });
    expect(scoreItems(items('finance', 139, 61), DEFAULT_WEIGHTS)).toMatchObject({ displayed: 70, level: 'Progressing' });
    expect(scoreItems(items('finance', 119, 81), DEFAULT_WEIGHTS)).toMatchObject({ displayed: 60, level: 'Rebuilding' });
    expect(scoreItems(items('finance', 118, 82), DEFAULT_WEIGHTS)).toMatchObject({ displayed: 59, level: 'Reset and Recover' });
  });

  it('roundHalfUp ignores floating point noise', () => {
    expect(roundHalfUp(94.4999)).toBe(94); // truly below the boundary
    expect(roundHalfUp(94.49999999999999)).toBe(95); // noise below 1e-6 counts as exactly 94.5
    expect(roundHalfUp(94.5)).toBe(95);
    expect(roundHalfUp(0.1 + 0.2 + 94.2)).toBe(95); // 94.5 plus floating point noise
  });
});
