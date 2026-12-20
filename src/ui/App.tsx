import { useState } from 'react';
import { useStore } from './store';
import { Dashboard, ScoreChip } from './Dashboard';
import { Plan } from './Plan';
import { Money } from './Money';
import { Care } from './Care';
import { More } from './More';
import { PANEL_PLANS } from '../domain/modes';
import { setMode } from '../domain/settings';
import { modeOn } from '../domain/state';
import { MODES } from '../domain/types';
import { formatDayLabel } from '../domain/time';

export type Tab = 'today' | 'plan' | 'money' | 'care' | 'more';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: '◉' },
  { id: 'plan', label: 'Plan', icon: '☰' },
  { id: 'money', label: 'Money', icon: '$' },
  { id: 'care', label: 'Care', icon: '♡' },
  { id: 'more', label: 'More', icon: '⋯' },
];

export function App({ initialTab = 'today' }: { initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const { state, today, update, announce, message, saveStatus } = useStore();
  const mode = modeOn(state, today);
  const go = (t: Tab) => {
    setTab(t);
    window.scrollTo?.(0, 0);
  };
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      {import.meta.env.VITE_PUBLIC_TEST === '1' && (
        <p className="public-banner" role="note">Public test build. Use sample data only. Do not enter real information.</p>
      )}
      <header className="top">
        <div className="motif" aria-hidden="true" />
        <div>
          <p className="eyebrow">Project HER · sample data, not real</p>
          <h1>{tab === 'today' ? formatDayLabel(today) : TABS.find((t) => t.id === tab)!.label}</h1>
          {tab === 'today' && <p className="sub">Your day started at {Math.floor(state.settings.dayBoundaryMinutes / 60) % 12 || 12}:{String(state.settings.dayBoundaryMinutes % 60).padStart(2, '0')} {state.settings.dayBoundaryMinutes < 720 ? 'AM' : 'PM'}.</p>}
        </div>
        <ScoreChip />
        <fieldset className="modes">
          <legend className="sr">Mode</legend>
          {MODES.map((m) => (
            <label key={m} className={mode === m ? 'seg on' : 'seg'}>
              <input type="radio" name="mode" checked={mode === m} onChange={() => { update((s, c) => setMode(s, m, c.today, c.nowTs)); announce(`${PANEL_PLANS[m].label} mode`); }} />
              <span>{PANEL_PLANS[m].label}</span>
            </label>
          ))}
        </fieldset>
        <p className="blurb">{PANEL_PLANS[mode].blurb}</p>
      </header>
      <main id="main" tabIndex={-1}>
        {tab === 'today' && <Dashboard go={go} />}
        {tab === 'plan' && <Plan />}
        {tab === 'money' && <Money />}
        {tab === 'care' && <Care />}
        {tab === 'more' && <More />}
      </main>
      <div className="live" role="status" aria-live="polite" aria-atomic="true">{message}</div>
      {saveStatus === 'error' && <p role="alert" className="save-error">Could not save on this device. Download a backup from More.</p>}
      <nav className="bottom" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} type="button" className="navbtn" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <span aria-hidden="true" className="ico">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
