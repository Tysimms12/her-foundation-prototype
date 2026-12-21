import type { AppState, InkColor, InkPage, Stroke } from './types';

/** Largest handwriting kept for one page, in points, and across the whole planner. Protects a nearly full device. */
export const INK_PAGE_MAX_POINTS = 20000;
export const INK_TOTAL_MAX_POINTS = 150000;
/** A stroke longer than this is stored as several linked strokes so every synced row stays small. */
export const INK_STROKE_MAX_POINTS = 600;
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
export const strokePoints = (strokes: Stroke[]): number => strokes.reduce((n, s) => n + s.p.length / 2, 0);
export const totalPoints = (state: AppState): number => Object.values(state.ink).reduce((n, p) => n + pointCount(p), 0);

/** A new, simplified stroke (or several, if it is very long). Ids are random so two devices never collide. */
export function makeStrokes(c: InkColor, w: 1 | 2 | 3, points: number[], nowTs: number, rand: () => number = Math.random): Stroke[] {
  const p = simplify(points);
  if (p.length < 2) return [];
  const base = `${nowTs.toString(36)}${Math.floor(rand() * 36 ** 4).toString(36).padStart(4, '0')}`;
  const max = INK_STROKE_MAX_POINTS * 2;
  if (p.length <= max) return [{ id: base, o: nowTs, c, w, p }];
  const out: Stroke[] = [];
  for (let i = 0, n = 0; i < p.length - 2; i += max - 2, n++) {
    out.push({ id: `${base}-${n}`, o: nowTs + n / 1000, c, w, p: p.slice(i, Math.min(p.length, i + max)) });
  }
  return out;
}

/** Drawing order: oldest first, ties by id, so every device paints the same page the same way. */
export const sortStrokes = (strokes: Stroke[]): Stroke[] => [...strokes].sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Old saved ink had no ids. Give each stroke a stable id from where it sits so both a restore and a second device agree. */
export function normalizeInk(ink: Record<string, InkPage>): Record<string, InkPage> {
  const out: Record<string, InkPage> = {};
  for (const [key, page] of Object.entries(ink ?? {})) {
    out[key] = { strokes: page.strokes.map((s, i) => ({ ...s, id: s.id ?? `L${i}x${s.p.length}y${s.p[0] ?? 0}_${s.p[1] ?? 0}`, o: typeof s.o === 'number' ? s.o : i })) };
  }
  return out;
}

export type InkResult = { state: AppState; ok: true } | { state: AppState; ok: false; reason: 'page-full' | 'device-full' };

/** Would this whole page of strokes fit within the limits? */
export function inkFits(state: AppState, key: string, strokes: Stroke[]): null | 'page-full' | 'device-full' {
  const n = strokePoints(strokes);
  if (n > INK_PAGE_MAX_POINTS) return 'page-full';
  if (totalPoints(state) - pointCount(state.ink[key]) + n > INK_TOTAL_MAX_POINTS) return 'device-full';
  return null;
}

/** Replace a page's strokes in one step (used by the writing surface, which keeps a working copy while you write). */
export function replaceInk(state: AppState, key: string, strokes: Stroke[]): InkResult {
  const bad = inkFits(state, key, strokes);
  if (bad) return { state, ok: false, reason: bad };
  if (strokes.length === 0) return { state: clearInk(state, key), ok: true };
  return { state: { ...state, ink: { ...state.ink, [key]: { strokes } } }, ok: true };
}

export function addStroke(state: AppState, key: string, stroke: Omit<Stroke, 'id' | 'o'> & Partial<Pick<Stroke, 'id' | 'o'>>, nowTs = 0): InkResult {
  const made = stroke.id ? [{ ...stroke, id: stroke.id, o: stroke.o ?? nowTs, p: simplify(stroke.p) } as Stroke] : makeStrokes(stroke.c, stroke.w, stroke.p, nowTs);
  if (made.length === 0 || made[0].p.length < 2) return { state, ok: true };
  const page = state.ink[key] ?? { strokes: [] };
  return replaceInk(state, key, [...page.strokes, ...made]);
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

/** Eraser on a list of strokes: drop every stroke that passes within `radius` page units of the point. Returns the same array if nothing was hit. */
export function eraseStrokes(strokes: Stroke[], x: number, y: number, radius = 14): Stroke[] {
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
  const kept = strokes.filter((s) => !hit(s));
  return kept.length === strokes.length ? strokes : kept;
}

export function eraseAt(state: AppState, key: string, x: number, y: number, radius = 14): AppState {
  const page = state.ink[key];
  if (!page) return state;
  const strokes = eraseStrokes(page.strokes, x, y, radius);
  if (strokes === page.strokes) return state;
  return strokes.length === 0 ? clearInk(state, key) : { ...state, ink: { ...state.ink, [key]: { strokes } } };
}

export const INK_COLORS: InkColor[] = ['ink', 'secondary', 'accent'];
