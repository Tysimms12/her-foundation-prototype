import { CATEGORIES, type Category } from './types';

export type ScoreStatus = 'pending' | 'done' | 'missed' | 'excused' | 'optedOut' | 'noData' | 'notApplicable';

export interface ScoreItem {
  category: Category;
  status: ScoreStatus;
}

export type Level = 'Executive' | 'Thriving' | 'Progressing' | 'Rebuilding' | 'Reset and Recover';

export interface CategoryScore {
  category: Category;
  done: number;
  eligible: number;
  weight: number;
  rate: number | null;
  included: boolean;
}

export interface ScoreResult {
  /** Unrounded 0 to 100, or null when nothing was eligible. Null is "unscored", never zero. */
  score: number | null;
  /** The number the user sees. The level is always derived from this, never from the unrounded score. */
  displayed: number | null;
  level: Level | null;
  numerator: number;
  denominator: number;
  categories: CategoryScore[];
  omitted: Category[];
}

const ELIGIBLE: ScoreStatus[] = ['done', 'missed', 'pending'];

/**
 * Level policy: round the score half-up to a whole number, then pick the level from that
 * displayed number, so the number and the label can never disagree.
 * 95-100 Executive, 80-94 Thriving, 70-79 Progressing, 60-69 Rebuilding, below 60 Reset and Recover.
 */
export function levelFor(displayed: number): Level {
  if (displayed >= 95) return 'Executive';
  if (displayed >= 80) return 'Thriving';
  if (displayed >= 70) return 'Progressing';
  if (displayed >= 60) return 'Rebuilding';
  return 'Reset and Recover';
}

export function roundHalfUp(x: number): number {
  return Math.floor(Math.round(x * 1e6) / 1e6 + 0.5);
}

/**
 * Category completion rate on eligible actions, weighted, renormalized over the categories that
 * have eligible commitments. Excused, opted-out, no-data and not-applicable items are excluded.
 */
export function scoreItems(items: ScoreItem[], weights: Record<Category, number>): ScoreResult {
  const categories: CategoryScore[] = CATEGORIES.map((category) => {
    const mine = items.filter((i) => i.category === category && ELIGIBLE.includes(i.status));
    const done = mine.filter((i) => i.status === 'done').length;
    const eligible = mine.length;
    const weight = weights[category] ?? 0;
    return { category, done, eligible, weight, rate: eligible > 0 ? done / eligible : null, included: eligible > 0 && weight > 0 };
  });
  const included = categories.filter((c) => c.included);
  const totalWeight = included.reduce((s, c) => s + c.weight, 0);
  const omitted = categories.filter((c) => !c.included).map((c) => c.category);
  const numerator = included.reduce((s, c) => s + c.done, 0);
  const denominator = included.reduce((s, c) => s + c.eligible, 0);
  if (included.length === 0 || totalWeight === 0) {
    return { score: null, displayed: null, level: null, numerator: 0, denominator: 0, categories, omitted };
  }
  const score = (included.reduce((s, c) => s + c.weight * (c.rate as number), 0) / totalWeight) * 100;
  const displayed = roundHalfUp(score);
  return { score, displayed, level: levelFor(displayed), numerator, denominator, categories, omitted };
}
