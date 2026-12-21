import type { AppState, InkColor, InkPage, Stroke } from './types';

/** Largest handwriting kept for one page, in points, and across the whole planner. Protects a nearly full device. */
export const INK_PAGE_MAX_POINTS = 20000;
export const INK_TOTAL_MAX_POINTS = 150000;
export const INK_WIDTHS = [1, 2, 3] as const;

const round = (n: number) => Math.round(n);

/** Drop points that barely move, and round to whole page units, so a stroke stays small. */
export function simplify(points: number[], minStep = 2): number[] {
  if (points.length < 4) return points.map(round);
  const out: number[] = [round(points[0]), round(points[1])];
  for (let i = 2; i < points.length - 2; i += 2) {
    const dx = points[i] - out[out.length - 2];
    const dy = points[i + 1] - out[out.length - 1];
    if (dx * dx + dy * dy >= minStep * minStep) out.push(round(points[i]), round(points[i + 1]));
  }
  out.push(round(points[points.length - 2]), round(points[points.length - 1]));
  return out;
}

export const pointCount = (page: InkPage | undefined): number => (page ? page.strokes.reduce((n, s) => n + s.p.length / 2, 0) : 0);
export const totalPoints = (state: AppState): number => Object.values(state.ink).reduce((n, p) => n + pointCount(p), 0);

export type InkResult = { state: AppState; ok: true } | { state: AppState; ok: false; reason: 'page-full' | 'device-full' };

export function addStroke(state: AppState, key: string, stroke: Stroke): InkResult {
  const p = simplify(stroke.p);
  if (p.length < 2) return { state, ok: true };
  const clean: Stroke = { c: stroke.c, w: stroke.w, p };
  const page = state.ink[key] ?? { strokes: [] };
  if (pointCount(page) + p.length / 2 > INK_PAGE_MAX_POINTS) return { state, ok: false, reason: 'page-full' };
  if (totalPoints(state) + p.length / 2 > INK_TOTAL_MAX_POINTS) return { state, ok: false, reason: 'device-full' };
  return { state: { ...state, ink: { ...state.ink, [key]: { strokes: [...page.strokes, clean] } } }, ok: true };
}

export function undoStroke(state: AppState, key: string): AppState {
  const page = state.ink[key];
  if (!page || page.strokes.length === 0) return state;
  const strokes = page.strokes.slice(0, -1);
  if (strokes.length === 0) return clearInk(state, key);
  return { ...state, ink: { ...state.ink, [key]: { strokes } } };
}

export function clearInk(state: AppState, key: string): AppState {
  if (!(key in state.ink)) return state;
  const { [key]: _gone, ...rest } = state.ink;
  void _gone;
  return { ...state, ink: rest };
}

/** Eraser: remove every stroke that passes within `radius` page units of the point. */
export function eraseAt(state: AppState, key: string, x: number, y: number, radius = 14): AppState {
  const page = state.ink[key];
  if (!page) return state;
  const r2 = radius * radius;
  const hit = (s: Stroke) => {
    for (let i = 0; i < s.p.length; i += 2) {
      const dx = s.p[i] - x;
      const dy = s.p[i + 1] - y;
      if (dx * dx + dy * dy <= r2) return true;
      if (i >= 2) {
        // segment test so a fast sweep between two far points still erases
        const ax = s.p[i - 2], ay = s.p[i - 1], bx = s.p[i], by = s.p[i + 1];
        const vx = bx - ax, vy = by - ay;
        const len2 = vx * vx + vy * vy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / len2));
        const px = ax + t * vx - x, py = ay + t * vy - y;
        if (px * px + py * py <= r2) return true;
      }
    }
    return false;
  };
  const strokes = page.strokes.filter((s) => !hit(s));
  if (strokes.length === page.strokes.length) return state;
  return strokes.length === 0 ? clearInk(state, key) : { ...state, ink: { ...state.ink, [key]: { strokes } } };
}

export const INK_COLORS: InkColor[] = ['ink', 'secondary', 'accent'];
