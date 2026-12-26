import { useState } from 'react';
import { useStore } from './store';
import { Dashboard, ScoreChip } from './Dashboard';
import { Plan } from './Plan';
import { Money } from './Money';
import { Care } from './Care';
import { More } from './More';
import { Month, monthLabel } from './Month';
import { Week, weekLabel } from './Week';
import { DayPage } from './Day';
import { Journal } from './Journal';
import { Academy } from './Academy';
import { Icon } from './trackers';
import { Butterfly } from './Butterfly';
import { Flourish, SheetFrame } from './Luxe';
import { PANEL_PLANS } from '../domain/modes';
import { setMode } from '../domain/settings';
import { modeOn } from '../domain/state';
import { MODES } from '../domain/types';
import { formatDayLabel, type DayKey } from '../domain/time';
import { firstOfMonth, weekOf } from '../domain/calendar';

export type Tab = 'today' | 'month' | 'week' | 'day' | 'journal' | 'academy' | 'plan' | 'money' | 'care' | 'more';
const TABS: { id: Tab; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'today', label: 'Home', icon: 'home' },
  { id: 'month', label: 'Month', icon: 'month' },
  { id: 'week', label: 'Week', icon: 'week' },
  { id: 'day', label: 'Day', icon: 'day' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
  { id: 'academy', label: 'Academy', icon: 'academy' },
  { id: 'plan', label: 'Tasks', icon: 'tasks' },
  { id: 'money', label: 'Money', icon: 'money' },
  { id: 'care', label: 'Care', icon: 'care' },
  { id: 'more', label: 'More', icon: 'more' },
];
const SUBTITLE: Partial<Record<Tab, string>> = {
  today: 'your command center',
  month: 'a month at a glance',
  week: 'your seven-day spread',
  day: 'plan today, shine always',
  journal: 'soft words, safe place',
  academy: 'learn at your own pace',
  plan: 'tasks and the master list',
  money: 'bills first',
  care: 'commitments and score',
  more: 'settings and backup',
};

export function App({ initialTab = 'today', initialDay }: { initialTab?: Tab; initialDay?: DayKey }) {
  const { state, today, update, announce, message, saveStatus } = useStore();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [viewDay, setViewDay] = useState<DayKey>(initialDay ?? today);
  const [anchor, setAnchor] = useState<DayKey>(firstOfMonth(initialDay ?? today));
  const mode = modeOn(state, today);
  const go = (t: Tab) => {
    setTab(t);
    window.scrollTo?.(0, 0);
  };
  const openDay = (d: DayKey) => {
    setViewDay(d);
    go('day');
  };
  const title =
    tab === 'today' ? formatDayLabel(today)
    : tab === 'month' ? monthLabel(anchor)
    : tab === 'week' ? `Week of ${weekLabel(weekOf(viewDay, state.settings.weekStartsOn))}`
    : tab === 'day' ? formatDayLabel(viewDay)
    : tab === 'journal' ? (state.settings.decorations === 'butterflies' ? 'Private Sanctuary' : 'Journal')
    : tab === 'academy' ? 'HER Academy'
    : TABS.find((t) => t.id === tab)!.label;
  const calm = true;
  // Soft-luxury details (fine gold border, serif titles, tape labels) go on the calm pages when decorations are on.
  const luxe = calm && state.settings.decorations === 'butterflies';
  // The journal is a quiet page: no score chip or mode buttons repeated from the command center (they stay on Home, Day, Week and Month; Care keeps the score chip, every other page is quiet).
  const quietHeader = luxe && !['today', 'day', 'week', 'month', 'care'].includes(tab);
  return (
    <div className={`${state.settings.handwritingFont ? 'shell hwf' : 'shell'}${calm ? ' calm' : ''}${luxe ? ' luxe' : ''}`}>
      {luxe && <SheetFrame />}
      <a className="skip" href="#main">Skip to content</a>
      {import.meta.env.VITE_PUBLIC_TEST === '1' && (
        <p className="public-banner" role="note">Public test build. Use sample data only. Do not enter real information.</p>
      )}
      <header className="top">
        {state.settings.decorations === 'butterflies' && <Butterfly className="bf-head" size={70} rotate={14} swoosh />}
        <div className="top-text">
          <p className="eyebrow">Project HER · sample data, not real</p>
          <h1>{title}</h1>
          {luxe && <Flourish />}
          <p className="script">{SUBTITLE[tab]}</p>
          {tab === 'today' && <p className="sub">Your day started at {Math.floor(state.settings.dayBoundaryMinutes / 60) % 12 || 12}:{String(state.settings.dayBoundaryMinutes % 60).padStart(2, '0')} {state.settings.dayBoundaryMinutes < 720 ? 'AM' : 'PM'}.</p>}
        </div>
        {!quietHeader && <ScoreChip />}
        {!quietHeader && <fieldset className="modes">
          <legend className="sr">Mode</legend>
          {MODES.map((m) => (
            <label key={m} className={mode === m ? 'seg on' : 'seg'}>
              <input type="radio" name="mode" checked={mode === m} onChange={() => { update((s, c) => setMode(s, m, c.today, c.nowTs)); announce(`${PANEL_PLANS[m].label} mode`); }} />
              <span>{PANEL_PLANS[m].label}</span>
            </label>
          ))}
        </fieldset>}
        <p className="blurb">{PANEL_PLANS[mode].blurb}</p>
      </header>
      <main id="main" tabIndex={-1}>
        {tab === 'today' && <Dashboard go={go} />}
        {tab === 'month' && <Month anchor={anchor} setAnchor={setAnchor} viewDay={viewDay} openDay={openDay} />}
        {tab === 'week' && <Week day={viewDay} setDay={setViewDay} openDay={openDay} />}
        {tab === 'day' && <DayPage day={viewDay} setDay={setViewDay} go={go} />}
        {tab === 'journal' && <Journal day={viewDay} setDay={setViewDay} />}
        {tab === 'academy' && <Academy />}
        {tab === 'plan' && <Plan />}
        {tab === 'money' && <Money />}
        {tab === 'care' && <Care />}
        {tab === 'more' && <More />}
      </main>
      <div className="live" role="status" aria-live="polite" aria-atomic="true">{message}</div>
      {saveStatus === 'error' && <p role="alert" className="save-error">Could not save on this device. Download a backup from More.</p>}
      <nav className="tabs" aria-label="Main">
        <ul>
          {TABS.map((t, i) => (
            <li key={t.id}>
              <button type="button" className={`navbtn tone-${i % 4}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
                <span className="ico"><Icon name={t.icon} /></span>
                <span className="navlabel">{t.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
