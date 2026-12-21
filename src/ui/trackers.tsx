import type { ReactNode } from 'react';

/** Small line icons. Decorative: every use sits next to a text label. */
export function Icon({ name }: { name: 'home' | 'month' | 'week' | 'day' | 'journal' | 'academy' | 'tasks' | 'money' | 'care' | 'more' | 'leaf' | 'plus' }) {
  const d: Record<string, ReactNode> = {
    home: <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />,
    month: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
    week: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h16M4 14h16" /></>,
    day: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
    journal: <><path d="M6 4h11a1 1 0 0 1 1 1v15H7a1 1 0 0 1-1-1z" /><path d="M6 4v15M10 9h5" /></>,
    academy: <><path d="M3 9l9-5 9 5-9 5z" /><path d="M7 11.5V16c2.5 2 7.5 2 10 0v-4.5" /></>,
    tasks: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12l3 3 5-6" /></>,
    money: <><circle cx="12" cy="12" r="8" /><path d="M14.5 9.5c-.6-.9-1.5-1.3-2.5-1.3-1.4 0-2.4.7-2.4 1.8 0 2.7 5 1.3 5 4 0 1.1-1.1 1.9-2.6 1.9-1.2 0-2.2-.5-2.8-1.4M12 6.5v11" /></>,
    care: <path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z" />,
    more: <><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>,
    leaf: <path d="M12 21V9M12 15c-4 0-6-2.5-6-6 3.5 0 6 2 6 6zM12 11c0-3.5 2-5.5 6-5.5 0 3.5-2 5.5-6 5.5z" />,
    plus: <path d="M12 5v14M5 12h14" />,
  };
  return (
    <svg viewBox="0 0 24 24" width="1.3em" height="1.3em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {d[name]}
    </svg>
  );
}

const MOUTHS = ['M8 17c1.2-1.4 2.6-2 4-2s2.8.6 4 2', 'M8 16.5c1.2-.8 2.6-1.1 4-1.1s2.8.3 4 1.1', 'M8 15.5h8', 'M8 14.5c1.2.8 2.6 1.1 4 1.1s2.8-.3 4-1.1', 'M8 14c1.2 1.4 2.6 2 4 2s2.8-.6 4-2'];
const MOOD_WORDS = ['Very low', 'Low', 'Okay', 'Good', 'Great'];

/** Five faces. Real radio inputs, so keyboard and screen readers work. Selected face is filled and gets a ring. */
export function MoodFaces({ name, value, onChange, legend = 'Mood' }: { name: string; value: number | null; onChange: (n: number) => void; legend?: string }) {
  return (
    <fieldset className="faces">
      <legend>{legend}</legend>
      <div className="faces-row">
        {MOOD_WORDS.map((w, i) => {
          const on = value === i + 1;
          return (
            <label key={w} className={on ? 'face on' : 'face'}>
              <input type="radio" name={name} checked={on} onChange={() => onChange(i + 1)} aria-label={`${legend}: ${w}`} />
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="10.2" className="face-bg" />
                <circle cx="8.8" cy="9.5" r="1.2" className="face-ink" />
                <circle cx="15.2" cy="9.5" r="1.2" className="face-ink" />
                <path d={MOUTHS[i]} fill="none" className="face-line" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Five-segment battery for energy. */
export function Battery({ name, value, onChange, legend = 'Energy' }: { name: string; value: number | null; onChange: (n: number) => void; legend?: string }) {
  return (
    <fieldset className="battery">
      <legend>{legend}</legend>
      <div className="battery-row">
        {[1, 2, 3, 4, 5].map((n) => {
          const filled = value !== null && n <= value;
          return (
            <label key={n} className={filled ? 'seg-b on' : 'seg-b'}>
              <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} aria-label={`${legend} ${n} of 5`} />
              <span aria-hidden="true" />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Row of glasses. Tap glass N to set the count to N; tap the last filled glass again to take one away. */
export function Glasses({ value, goal = 8, onChange }: { value: number; goal?: number; onChange: (n: number) => void }) {
  return (
    <div className="glasses" role="group" aria-label={`Water, goal ${goal} glasses`}>
      {Array.from({ length: goal }, (_, i) => {
        const filled = i < value;
        return (
          <button key={i} type="button" className={filled ? 'glass on' : 'glass'} aria-pressed={filled} aria-label={`Glass ${i + 1} of ${goal}`} onClick={() => onChange(i + 1 === value ? i : i + 1)}>
            <span aria-hidden="true" />
          </button>
        );
      })}
      <output className="glass-count" aria-label="Glasses of water">{value} of {goal}</output>
    </div>
  );
}

/** A tick circle button used for habits and self-care. Text label always visible; check mark shows when done. */
export function TickRow({ label, done, onToggle, hint }: { label: string; done: boolean; onToggle: () => void; hint?: string }) {
  return (
    <button type="button" className={done ? 'tick on' : 'tick'} aria-pressed={done} onClick={onToggle}>
      <span className="tick-dot" aria-hidden="true" />
      <span className="tick-text">{label}</span>
      {hint && <span className="hint">{hint}</span>}
    </button>
  );
}

/** One-tap choices. Chosen ones show a check; used instead of typing. */
export function Choices({ legend, options, chosen, onPick, max }: { legend: string; options: string[]; chosen: string[]; onPick: (v: string) => void; max?: number }) {
  const full = max !== undefined && chosen.length >= max;
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      <div className="choice-row">
        {options.map((o) => {
          const on = chosen.includes(o);
          return (
            <button key={o} type="button" className={on ? 'choice on' : 'choice'} aria-pressed={on} disabled={!on && full} onClick={() => onPick(o)}>{o}</button>
          );
        })}
      </div>
    </fieldset>
  );
}
