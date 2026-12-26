import { useState } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { NotePage } from './NotePage';
import { TickRow } from './trackers';
import { addDays, formatClock, formatDayLabel, type DayKey } from '../domain/time';
import { daySummary, slotMinutes, weekOf } from '../domain/calendar';
import { completeTask, masterList, reopenTask, scheduleTask } from '../domain/tasks';
import { habitDone, removeHabit, saveHabit, toggleHabit, setPageNote } from '../domain/planner';
import { minuteLabel } from './Day';

export const weekLabel = (days: DayKey[]): string => `${formatDayLabel(days[0], { month: 'short', day: 'numeric' })} to ${formatDayLabel(days[6], { month: 'short', day: 'numeric' })}`;

export function Week({ day, setDay, openDay }: { day: DayKey; setDay: (d: DayKey) => void; openDay: (d: DayKey) => void }) {
  const { state, today, update, uid, announce } = useStore();
  const days = weekOf(day, state.settings.weekStartsOn);
  const focusKey = `focus:${days[0]}`;
  const [habitText, setHabitText] = useState('');
  const [editHabits, setEditHabits] = useState(false);
  const master = masterList(state);
  return (
    <div className="weekpage">
      <nav className="datenav" aria-label="Choose a week">
        <button type="button" className="btn" aria-label="Previous week" onClick={() => setDay(addDays(days[0], -7))}>‹</button>
        <button type="button" className="btn" disabled={days.includes(today)} onClick={() => setDay(today)}>This week</button>
        <button type="button" className="btn" aria-label="Next week" onClick={() => setDay(addDays(days[0], 7))}>›</button>
        <span className="pill">{weekLabel(days)}</span>
      </nav>
      <div className="spread">
        <div className="page-left">
          <Card id="week-focus" title="Weekly focus">
            <label className="field"><span className="sr">Weekly focus</span>
              <input className="lined-input" type="text" value={state.pageNotes[focusKey] ?? ''} maxLength={200} onChange={(e) => update((s) => setPageNote(s, focusKey, e.target.value))} placeholder="One line for the week" autoComplete="off" />
            </label>
          </Card>
          {days.slice(0, 4).map((d) => <DayCard key={d} day={d} openDay={openDay} />)}
        </div>
        <div className="page-right">
          {days.slice(4).map((d) => <DayCard key={d} day={d} openDay={openDay} />)}
        </div>
      </div>
      <div className="week-bottom">
        <Card id="week-habits" title="Habits" action={<button type="button" className="btn small" aria-pressed={editHabits} onClick={() => setEditHabits(!editHabits)}>{editHabits ? 'Done' : 'Edit'}</button>}>
          {state.habits.length === 0 ? <p className="empty">No habits yet. Edit to add one.</p> : (
            <><p className="hint phone-only">Swipe sideways to see the whole week.</p><div className="habit-wrap" tabIndex={0} role="region" aria-label="Habit tracker, scrolls sideways if needed">
            <table className="habit-grid">
              <caption className="sr">Habit tracker for the week</caption>
              <thead>
                <tr><th scope="col"><span className="sr">Habit</span></th>{days.map((d) => <th key={d} scope="col" abbr={formatDayLabel(d)}>{formatDayLabel(d, { weekday: 'narrow' })}</th>)}</tr>
              </thead>
              <tbody>
                {state.habits.map((h) => (
                  <tr key={h.id}>
                    <th scope="row">{h.title}{editHabits && <button type="button" className="btn small" aria-label={`Remove habit: ${h.title}`} onClick={() => update((s) => removeHabit(s, h.id))}>Remove</button>}</th>
                    {days.map((d) => {
                      const done = habitDone(state, d, h.id);
                      return (
                        <td key={d}>
                          <button type="button" className={done ? 'dot on' : 'dot'} aria-pressed={done} aria-label={`${h.title}, ${formatDayLabel(d)}`} onClick={() => update((s) => toggleHabit(s, d, h.id))}><span aria-hidden="true" /></button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div></>
          )}
          {editHabits && (
            <form className="row form-row" onSubmit={(e) => { e.preventDefault(); if (habitText.trim()) { update((s) => saveHabit(s, { id: uid('h'), title: habitText })); announce(`Added habit ${habitText}`); setHabitText(''); } }}>
              <label className="field inline compact"><span>New habit</span><input type="text" value={habitText} maxLength={60} onChange={(e) => setHabitText(e.target.value)} autoComplete="off" /></label>
              <button type="submit" className="btn" disabled={!habitText.trim() || state.habits.length >= 12}>Add</button>
            </form>
          )}
        </Card>
        <Card id="week-notes" title="Notes for the week">
          <NotePage pageKey={`w:${days[0]}`} label={`Notes for the week of ${weekLabel(days)}`} minRows={6} />
        </Card>
      </div>
      {master.length > 0 && <p className="hint">Tip: use “Schedule a task” on a day to move something from your master list onto it.</p>}
    </div>
  );
}

function DayCard({ day: d, openDay: open }: { day: DayKey; openDay: (d: DayKey) => void }) {
  const { state, today, update, announce } = useStore();
  const master = masterList(state);
  const sum = daySummary(state, d);
  const tz = state.settings.timeZone;
  // Events and time blocks together, in time order.
  const timed = [
    ...sum.events.map((e) => ({ key: `e${e.id}`, at: slotMinutes(e.startTs, d, tz), tag: 'Event', text: `${formatClock(e.startTs, tz)} ${e.title}` })),
    ...sum.blocks.map((b) => ({ key: `b${b.id}`, at: b.startMin, tag: 'Block', text: `${minuteLabel(b.startMin)} ${b.title}${b.done ? ' (done)' : ''}` })),
  ].sort((a, b) => a.at - b.at);
  const total = sum.events.length + sum.tasks.length + sum.bills.length + sum.blocks.length;
  return (
    <Card id={`wk-${d}`} title={formatDayLabel(d, { weekday: 'long', month: 'short', day: 'numeric' }) + (d === today ? ' · today' : '')} action={<button type="button" className="btn small" aria-label={`Open ${formatDayLabel(d)}`} onClick={() => open(d)}>Open</button>}>
      {total === 0 && <p className="empty">Nothing planned.</p>}
      <ul className="lines-list">
        {timed.map((x) => (
          <li key={x.key} className="line-row"><span className="tag">{x.tag}</span><span className="grow">{x.text}</span></li>
        ))}
        {sum.tasks.map((t) => (
          <li key={t.id} className="line-row"><TickRow label={t.title} done={t.status === 'done'} onToggle={() => update((s, c) => (t.status === 'done' ? reopenTask(s, t.id) : completeTask(s, t.id, c.today)))} /></li>
        ))}
        {sum.bills.map((b) => <li key={b.id} className="line-row"><span className="tag">Bill due</span><span className="grow">{b.payee}</span></li>)}
      </ul>
      {master.length > 0 && (
        <details className="addmenu">
          <summary>Schedule a task</summary>
          <div className="addmenu-body">
            <label className="field inline compact">
              <span className="sr">Schedule a task on {formatDayLabel(d)}</span>
              <select value="" onChange={(e) => { const id = e.target.value; if (id) { update((s) => scheduleTask(s, id, d)); announce('Task scheduled'); } }}>
                <option value="">Choose from the master list…</option>
                {master.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
          </div>
        </details>
      )}
    </Card>
  );
}
