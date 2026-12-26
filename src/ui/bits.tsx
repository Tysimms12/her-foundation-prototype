import type { ReactNode } from 'react';

/** A page card. Color-block look: tint and label color rotate through the palette by position (see planner.css). `tone` forces one. */
export function Card({ id, title, children, action, tone, fold, meta }: { id: string; title: string; children: ReactNode; action?: ReactNode; tone?: 0 | 1 | 2 | 3; fold?: boolean; meta?: string }) {
  if (fold) {
    // Expandable section: closed until opened, so the page stays calm. The summary is the heading.
    return (
      <section className={tone === undefined ? 'card fold' : `card fold tone-${tone}`} aria-labelledby={`${id}-h`} data-card={id}>
        <details>
          <summary><h2 id={`${id}-h`}>{title}</h2>{meta && <span className="fold-meta">{meta}</span>}</summary>
          <div className="fold-body">{children}</div>
        </details>
      </section>
    );
  }
  return (
    <section className={tone === undefined ? 'card' : `card tone-${tone}`} aria-labelledby={`${id}-h`} data-card={id}>
      <div className="card-head">
        <h2 id={`${id}-h`}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A labelled +/- control for small counts (water, meals). */
export function Stepper({ label, value, onChange, min = 0, max = 30 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span className="stepper-label" aria-hidden="true">{label}</span>
      <button type="button" className="btn icon" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-label={`${label} count`}>{value}</output>
      <button type="button" className="btn icon" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

/** 1 to 5 choice. Uses real radio inputs so keyboard and screen readers work without extra code. */
export function Scale({ legend, name, value, onChange, low, high }: { legend: string; name: string; value: number | null; onChange: (n: number) => void; low: string; high: string }) {
  return (
    <fieldset className="scale">
      <legend>{legend} <span className="hint">1 = {low}, 5 = {high}</span></legend>
      <div className="scale-row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={value === n ? 'chip on' : 'chip'}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
            <span>{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Small "Edit / Done" switch: Remove buttons and length pickers show only while editing, so the page stays calm. */
export function EditToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return <button type="button" className="linkish" aria-pressed={on} onClick={() => set(!on)}>{on ? 'Done editing' : 'Edit'}</button>;
}
