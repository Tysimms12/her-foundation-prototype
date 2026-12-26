import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useStore } from './store';
import { Butterfly } from './Butterfly';
import { eraseStrokes, inkFits, makeStrokes, replaceInk } from '../domain/ink';
import { setPageNote } from '../domain/planner';
import type { InkColor, Stroke } from '../domain/types';

const UNITS = 1000;
const WIDTH_PX: Record<1 | 2 | 3, number> = { 1: 1.6, 2: 2.6, 3: 4.2 };
const COLOR_LABEL: Record<InkColor, string> = { ink: 'Dark', secondary: 'Brown', accent: 'Gold' };

type Tool = 'pen' | 'eraser';

/**
 * A lined page you can type on or write on. Typing is a normal text field (so a keyboard, dictation and
 * iPadOS handwriting-to-text all work where the device offers them). "Write" turns the page into an ink
 * surface that takes any pointer, including a plain capacitive stylus, which looks like a finger to the iPad.
 * There is no pressure and no palm rejection by pen type: that cannot be known for a plain stylus.
 */
export function NotePage({ pageKey, label, minRows = 6, placeholder }: { pageKey: string; label: string; minRows?: number; placeholder?: string }) {
  const { state, theme, update, announce } = useStore();
  const text = state.pageNotes[pageKey] ?? '';
  return <NoteSurface inkKey={pageKey} label={label} minRows={minRows} placeholder={placeholder} text={text} onText={(t) => update((s) => setPageNote(s, pageKey, t))} themeInk={{ ink: theme.ink, secondary: theme.secondary, accent: theme.accentText }} announce={announce} />;
}

/** Same surface, with the typed text stored by the caller (journal entries keep text on the entry). */
export function NoteSurface({
  inkKey, label, minRows = 6, placeholder, text, onText, themeInk, announce, textId,
}: {
  inkKey: string; label: string; minRows?: number; placeholder?: string; text: string; onText: (t: string) => void;
  themeInk: Record<InkColor, string>; announce: (m: string) => void; textId?: string;
}) {
  const { state, update } = useStore();
  const [mode, setMode] = useState<'type' | 'write'>('type');
  const [tool, setTool] = useState<Tool>('pen');
  const [width, setWidth] = useState<1 | 2 | 3>(2);
  const [color, setColor] = useState<InkColor>('ink');
  const [confirmClear, setConfirmClear] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const page = state.ink[inkKey];

  // ---- Writing engine -------------------------------------------------------------------------------------------
  // While you write, strokes live in a working copy and are painted straight onto the canvas, a few points at a time.
  // Nothing in the app (saving, syncing, re-rendering) runs per point or per stroke: the working copy is handed to the
  // app in one step after a short pause, when you tap Done, leave the page or switch away.
  const work = useRef<Stroke[]>(page?.strokes ?? []);
  const dirty = useRef(false);
  const timer = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const workKey = useRef(inkKey);
  const live = useRef<{ id: number; pts: number[]; n: number; mid: [number, number]; lastTs: number } | null>(null);
  const geo = useRef({ w: UNITS, h: 200, k: 1, left: 0, top: 0 });
  const latest = useRef({ state, mode, tool, width, color, colors: themeInk, inkKey });
  latest.current = { state, mode, tool, width, color, colors: themeInk, inkKey };
  const [hasInk, setHasInk] = useState(work.current.length > 0);
  const syncHasInk = () => setHasInk(work.current.length > 0);

  // The text field grows with its content so the writing surface always covers the whole page.
  useLayoutEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.max(t.scrollHeight, 0)}px`;
  }, [text, minRows]);

  const measure = useCallback(() => {
    const c = canvas.current;
    const w = wrap.current;
    if (!c || !w) return null;
    const rect = w.getBoundingClientRect();
    const cssW = rect.width || UNITS;
    const cssH = rect.height || 200;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(cssW * dpr) || c.height !== Math.round(cssH * dpr)) {
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
    }
    geo.current = { w: cssW, h: cssH, k: cssW / UNITS, left: rect.left, top: rect.top };
    const ctx = c.getContext?.('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return ctx;
  }, []);

  const pen = (ctx: CanvasRenderingContext2D, c: InkColor, w: 1 | 2 | 3) => {
    ctx.strokeStyle = latest.current.colors[c];
    ctx.fillStyle = latest.current.colors[c];
    ctx.lineWidth = WIDTH_PX[w];
  };
  /** Smooth path through the points: a curve from midpoint to midpoint. The same rule paints a whole stroke or just its newest part. */
  const segments = (ctx: CanvasRenderingContext2D, p: number[], from: number, mid: [number, number], k: number): [number, number] => {
    ctx.beginPath();
    ctx.moveTo(mid[0] * k, mid[1] * k);
    let m = mid;
    for (let j = from; j < p.length / 2; j++) {
      const px = p[2 * j - 2], py = p[2 * j - 1];
      m = [(px + p[2 * j]) / 2, (py + p[2 * j + 1]) / 2];
      ctx.quadraticCurveTo(px * k, py * k, m[0] * k, m[1] * k);
    }
    ctx.stroke();
    return m;
  };
  const paintStroke = (ctx: CanvasRenderingContext2D, s: { c: InkColor; w: 1 | 2 | 3; p: number[] }, k: number) => {
    const p = s.p;
    if (p.length < 2) return;
    pen(ctx, s.c, s.w);
    if (p.length === 2) {
      ctx.beginPath();
      ctx.arc(p[0] * k, p[1] * k, WIDTH_PX[s.w] / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const m = segments(ctx, p, 1, [p[0], p[1]], k);
    ctx.beginPath();
    ctx.moveTo(m[0] * k, m[1] * k);
    ctx.lineTo(p[p.length - 2] * k, p[p.length - 1] * k);
    ctx.stroke();
  };

  const fullDraw = useCallback(() => {
    const ctx = measure();
    if (!ctx) return;
    const { w, h, k } = geo.current;
    ctx.clearRect(0, 0, w, h);
    for (const s of work.current) paintStroke(ctx, s, k);
    const l = live.current;
    if (l && l.pts.length >= 2) {
      paintStroke(ctx, { c: latest.current.color, w: latest.current.width, p: l.pts }, k);
      l.n = l.pts.length / 2;
      l.mid = [l.pts[l.pts.length - 2], l.pts[l.pts.length - 1]];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure]);

  const scheduleFull = () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { raf.current = null; fullDraw(); });
  };

  /** Paint only the points added since the last frame. */
  const paintLive = () => {
    const l = live.current;
    if (!l) return;
    const c = canvas.current;
    const ctx = c?.getContext?.('2d');
    if (!ctx) return;
    const { k } = geo.current;
    const total = l.pts.length / 2;
    if (total <= l.n) return;
    pen(ctx, latest.current.color, latest.current.width);
    l.mid = segments(ctx, l.pts, l.n, l.mid, k);
    l.n = total;
  };
  const frame = () => {
    raf.current = null;
    paintLive();
  };

  const flush = useCallback((sync = false) => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
    if (!dirty.current) return;
    dirty.current = false;
    const strokes = work.current;
    const key = workKey.current;
    const bad = inkFits(latest.current.state, key, strokes);
    if (bad) {
      announce(bad === 'page-full' ? 'This page is full of handwriting. Clear or erase some to keep writing.' : 'The planner has a lot of handwriting saved. Clear some pages to keep writing.');
      work.current = latest.current.state.ink[key]?.strokes ?? [];
      setHasInk(work.current.length > 0);
      fullDraw();
      return;
    }
    const commit = () => update((s) => replaceInk(s, key, strokes).state);
    if (sync) flushSync(commit); else commit();
  }, [announce, update, fullDraw]);

  const soon = useCallback(() => {
    dirty.current = true;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (live.current) soon(); // still writing: wait for the stroke to end
      else flush();
    }, 300);
  }, [flush]);

  // If this surface is reused for another page, save the old page first.
  useEffect(() => {
    if (workKey.current === inkKey) return;
    flush();
    workKey.current = inkKey;
    work.current = latest.current.state.ink[inkKey]?.strokes ?? [];
    setHasInk(work.current.length > 0);
    fullDraw();
  }, [inkKey, flush, fullDraw]);

  // Take over changes from the app (a sync from the other device, a restore) when there is nothing waiting to be saved.
  useEffect(() => {
    if (dirty.current) return;
    const incoming = page?.strokes ?? [];
    const same = incoming.length === work.current.length && incoming.every((s, i) => s === work.current[i]);
    if (same) return;
    work.current = incoming;
    setHasInk(incoming.length > 0);
    fullDraw();
  }, [page, fullDraw]);

  useEffect(() => { fullDraw(); }, [fullDraw, themeInk.ink, themeInk.secondary, themeInk.accent, text, mode]);
  useEffect(() => {
    const w = wrap.current;
    if (!w || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fullDraw());
    ro.observe(w);
    return () => ro.disconnect();
  }, [fullDraw]);

  // Save pending writing when the page is left, the tab is hidden or the app is closed.
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') flush(true); };
    const leave = () => flush(true);
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hide);
      flush();
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [flush]);
  useEffect(() => { if (mode === 'type') flush(); }, [mode, flush]);

  // Pointer handling is attached directly to the canvas, so each point costs almost nothing.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const toUnits = (x: number, y: number) => [((x - geo.current.left) / geo.current.w) * UNITS, ((y - geo.current.top) / geo.current.w) * UNITS] as const;
    const erase = (x: number, y: number) => {
      const next = eraseStrokes(work.current, x, y, 22);
      if (next === work.current) return;
      work.current = next;
      syncHasInk();
      soon();
      scheduleFull();
    };
    const down = (e: PointerEvent) => {
      const L = latest.current;
      if (L.mode !== 'write') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const now = performance.now();
      // First contact wins: a second touch (a resting palm) while one is drawing is ignored. A contact that went quiet is dropped.
      if (live.current && now - live.current.lastTs < 1000) return;
      live.current = null;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch { /* not supported everywhere */ }
      measure();
      const [x, y] = toUnits(e.clientX, e.clientY);
      live.current = { id: e.pointerId, pts: L.tool === 'pen' ? [x, y] : [], n: 1, mid: [x, y], lastTs: now };
      if (L.tool === 'eraser') { erase(x, y); return; }
      const ctx = c.getContext('2d');
      if (ctx) { pen(ctx, L.color, L.width); ctx.beginPath(); ctx.arc(x * geo.current.k, y * geo.current.k, WIDTH_PX[L.width] / 2, 0, Math.PI * 2); ctx.fill(); }
    };
    const move = (e: PointerEvent) => {
      const cur = live.current;
      if (!cur || cur.id !== e.pointerId) return;
      cur.lastTs = performance.now();
      const batch = e.getCoalescedEvents?.() ?? [];
      const events: { clientX: number; clientY: number }[] = batch.length ? batch : [e];
      const eraser = latest.current.tool === 'eraser';
      for (const ev of events) {
        const [x, y] = toUnits(ev.clientX, ev.clientY);
        if (eraser) erase(x, y);
        else cur.pts.push(x, y);
      }
      if (!eraser && raf.current === null) raf.current = requestAnimationFrame(frame);
    };
    const up = (e: PointerEvent) => {
      const cur = live.current;
      if (!cur || cur.id !== e.pointerId) return;
      if (raf.current !== null) { cancelAnimationFrame(raf.current); raf.current = null; }
      paintLive();
      live.current = null;
      if (latest.current.tool === 'pen' && cur.pts.length >= 2) {
        const made = makeStrokes(latest.current.color, latest.current.width, cur.pts, Date.now());
        if (made.length) {
          // Finish the line exactly where the pen lifted, then keep the stroke.
          const ctx = c.getContext('2d');
          if (ctx && cur.pts.length >= 4) {
            pen(ctx, latest.current.color, latest.current.width);
            ctx.beginPath();
            ctx.moveTo(cur.mid[0] * geo.current.k, cur.mid[1] * geo.current.k);
            ctx.lineTo(cur.pts[cur.pts.length - 2] * geo.current.k, cur.pts[cur.pts.length - 1] * geo.current.k);
            ctx.stroke();
          }
          const fits = inkFits(latest.current.state, workKey.current, [...work.current, ...made]);
          if (fits) {
            announce(fits === 'page-full' ? 'This page is full of handwriting. Clear or erase some to keep writing.' : 'The planner has a lot of handwriting saved. Clear some pages to keep writing.');
            scheduleFull();
          } else {
            work.current = [...work.current, ...made];
            syncHasInk();
            soon();
          }
        }
      }
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    return () => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, soon, announce]);

  const undo = () => {
    if (work.current.length === 0) return;
    work.current = work.current.slice(0, -1);
    syncHasInk();
    soon();
    scheduleFull();
  };
  const clearAll = () => {
    work.current = [];
    syncHasInk();
    soon();
    flush();
    fullDraw();
  };

  const id = textId ?? `note-${inkKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  return (
    <div className="notepage" data-ink-page={inkKey}>
      <div className="note-bar" role="group" aria-label={`${label} tools`}>
        <div className="seg2" role="radiogroup" aria-label={`${label}: how to add`}>
          <button type="button" role="radio" aria-checked={mode === 'type'} className={mode === 'type' ? 'on' : ''} onClick={() => setMode('type')}>Type</button>
          <button type="button" role="radio" aria-checked={mode === 'write'} className={mode === 'write' ? 'on' : ''} onClick={() => setMode('write')}>Write</button>
        </div>
        {mode === 'write' && (
          <>
            <div className="seg2" role="radiogroup" aria-label="Tool">
              <button type="button" role="radio" aria-checked={tool === 'pen'} className={tool === 'pen' ? 'on' : ''} onClick={() => setTool('pen')}>Pen</button>
              <button type="button" role="radio" aria-checked={tool === 'eraser'} className={tool === 'eraser' ? 'on' : ''} onClick={() => setTool('eraser')}>Eraser</button>
            </div>
            {tool === 'pen' && (
              <>
                <div className="seg2" role="radiogroup" aria-label="Pen width">
                  {([[1, 'Fine'], [2, 'Medium'], [3, 'Bold']] as const).map(([w, n]) => (
                    <button key={w} type="button" role="radio" aria-checked={width === w} className={width === w ? 'on' : ''} onClick={() => setWidth(w)}>{n}</button>
                  ))}
                </div>
                <div className="seg2" role="radiogroup" aria-label="Ink color">
                  {(['ink', 'secondary', 'accent'] as InkColor[]).map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={color === c} className={color === c ? 'on' : ''} onClick={() => setColor(c)}>
                      <span className="ink-dot" style={{ background: themeInk[c] }} aria-hidden="true" />{COLOR_LABEL[c]}
                    </button>
                  ))}
                </div>
              </>
            )}
            <button type="button" className="btn" disabled={!hasInk} onClick={undo}>Undo</button>
            {confirmClear ? (
              <>
                <button type="button" className="btn primary" onClick={() => { clearAll(); setConfirmClear(false); announce('Handwriting cleared on this page'); }}>Yes, clear writing</button>
                <button type="button" className="btn" onClick={() => setConfirmClear(false)}>Cancel</button>
              </>
            ) : <button type="button" className="btn" disabled={!hasInk} onClick={() => setConfirmClear(true)}>Clear writing</button>}
            <button type="button" className="btn primary" onClick={() => setMode('type')}>Done writing</button>
          </>
        )}
      </div>
      <div className={mode === 'write' ? 'note-wrap writing' : 'note-wrap'} ref={wrap}>
        <label htmlFor={id} className="sr">{label}</label>
        <textarea
          id={id}
          ref={area}
          className="lined"
          rows={minRows}
          value={text}
          placeholder={placeholder}
          readOnly={mode === 'write'}
          maxLength={5000}
          autoCapitalize="sentences"
          onChange={(e) => onText(e.target.value)}
        />
        <canvas
          ref={canvas}
          className="ink-canvas"
          data-testid={`ink-${inkKey}`}
          aria-hidden="true"
        />
        {state.settings.decorations === 'butterflies' && <Butterfly className="bf-corner" size={64} rotate={-18} />}
      </div>
      {mode === 'write' && <p className="hint">Writing mode: the page does not scroll under your stylus. Tap Done writing to scroll or type.</p>}
    </div>
  );
}
