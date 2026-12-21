import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from './store';
import { addStroke, clearInk, eraseAt, undoStroke, pointCount } from '../domain/ink';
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
  const live = useRef<{ id: number; pts: number[] } | null>(null);
  const page = state.ink[inkKey];
  const pageRef = useRef(page);
  pageRef.current = page;
  const colors = useRef(themeInk);
  colors.current = themeInk;

  // The text field grows with its content so the writing surface always covers the whole page.
  useLayoutEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.max(t.scrollHeight, 0)}px`;
  }, [text, minRows]);

  const draw = useCallback(() => {
    const c = canvas.current;
    const w = wrap.current;
    if (!c || !w) return;
    const rect = w.getBoundingClientRect();
    const cssW = rect.width || UNITS;
    const cssH = rect.height || 200;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== Math.round(cssW * dpr) || c.height !== Math.round(cssH * dpr)) {
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
    }
    const ctx = c.getContext?.('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const k = cssW / UNITS;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const paint = (s: Stroke) => {
      const p = s.p;
      if (p.length < 2) return;
      ctx.strokeStyle = colors.current[s.c];
      ctx.fillStyle = colors.current[s.c];
      ctx.lineWidth = WIDTH_PX[s.w];
      if (p.length === 2) {
        ctx.beginPath();
        ctx.arc(p[0] * k, p[1] * k, WIDTH_PX[s.w] / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(p[0] * k, p[1] * k);
      for (let i = 2; i < p.length - 2; i += 2) {
        const mx = (p[i] + p[i + 2]) / 2;
        const my = (p[i + 1] + p[i + 3]) / 2;
        ctx.quadraticCurveTo(p[i] * k, p[i + 1] * k, mx * k, my * k);
      }
      ctx.lineTo(p[p.length - 2] * k, p[p.length - 1] * k);
      ctx.stroke();
    };
    for (const s of pageRef.current?.strokes ?? []) paint(s);
    if (live.current) paint({ c: color, w: width, p: live.current.pts });
  }, [color, width]);

  useEffect(draw, [draw, page, themeInk.ink, themeInk.secondary, themeInk.accent, text]);
  useEffect(() => {
    const w = wrap.current;
    if (!w || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(w);
    return () => ro.disconnect();
  }, [draw]);

  const toUnits = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const w = r.width || UNITS;
    return [((e.clientX - r.left) / w) * UNITS, ((e.clientY - r.top) / w) * UNITS] as const;
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'write') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // First contact wins: a second touch (a resting palm) while one is drawing is ignored.
    if (live.current) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not supported everywhere */ }
    const [x, y] = toUnits(e);
    if (tool === 'eraser') {
      live.current = { id: e.pointerId, pts: [] };
      update((s) => eraseAt(s, inkKey, x, y));
      return;
    }
    live.current = { id: e.pointerId, pts: [x, y] };
    draw();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = live.current;
    if (!cur || cur.id !== e.pointerId) return;
    const batch = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
    const events: { clientX: number; clientY: number }[] = batch.length ? batch : [e.nativeEvent];
    const r = wrap.current!.getBoundingClientRect();
    const w = r.width || UNITS;
    for (const ev of events) {
      const x = ((ev.clientX - r.left) / w) * UNITS;
      const y = ((ev.clientY - r.top) / w) * UNITS;
      if (tool === 'eraser') update((s) => eraseAt(s, inkKey, x, y));
      else cur.pts.push(x, y);
    }
    if (tool === 'pen') draw();
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = live.current;
    if (!cur || cur.id !== e.pointerId) return;
    live.current = null;
    if (tool === 'pen' && cur.pts.length >= 2) {
      const stroke: Stroke = { c: color, w: width, p: cur.pts };
      update((s) => {
        const r = addStroke(s, inkKey, stroke);
        if (!r.ok) announce(r.reason === 'page-full' ? 'This page is full of handwriting. Clear or erase some to keep writing.' : 'The planner has a lot of handwriting saved. Clear some pages to keep writing.');
        return r.state;
      });
    }
    draw();
  };

  const hasInk = pointCount(page) > 0;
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
            <button type="button" className="btn" disabled={!hasInk} onClick={() => update((s) => undoStroke(s, inkKey))}>Undo</button>
            {confirmClear ? (
              <>
                <button type="button" className="btn primary" onClick={() => { update((s) => clearInk(s, inkKey)); setConfirmClear(false); announce('Handwriting cleared on this page'); }}>Yes, clear writing</button>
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
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
      </div>
      {mode === 'write' && <p className="hint">Writing mode: the page does not scroll under your stylus. Tap Done writing to scroll or type.</p>}
    </div>
  );
}
