import { useMemo, useState } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { NotePage } from './NotePage';
import { Battery, Choices, Glasses, MoodFaces, TickRow } from './trackers';
import { addDays, formatClock, formatDayLabel, type DayKey } from '../domain/time';
import { slotMinutes } from '../domain/calendar';
import { agendaFor } from '../domain/modes';
import { addToTopThree, completeTask, removeFromTopThree, reopenTask, scheduleTask, tasksOn, topThreeView } from '../domain/tasks';
import {
  AFFIRMATIONS, DURATIONS, GRATITUDE_CHOICES, MEAL_CHOICES, QUICK_BLOCKS, QUICK_ITEMS, SELF_CARE, TOMORROW_CHOICES, WORD_CHOICES,
  addBlock, addChecklistItem, applyRoutine, checklistProgress, dayPageOf, habitDone, overlapsOf, removeBlock, removeChecklistItem, routineApplied,
  setBlockDuration, setMeal, setWin, setWord, toggleBlock, toggleChecklistItem, toggleGratitude, toggleHabit, toggleSelfCare, toggleTomorrow,
} from '../domain/planner';
import { setCheckIn, setWellness } from '../domain/journal';
import { EMPTY_WELLNESS } from '../domain/journal';
import { MEAL_SLOTS, type MealSlot } from '../domain/types';

export const hourLabel = (h: number): string => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}${h >= 24 ? ' (next day)' : ''}`;
export const minuteLabel = (min: number): string => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${Math.floor(min / 60) % 24 < 12 ? 'AM' : 'PM'}`;

export function DayPage({ day, setDay, openDay }: { day: DayKey; setDay: (d: DayKey) => void; openDay?: (d: DayKey) => void }) {
  void openDay;
  const { state, today } = useStore();
  const label = day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : day === addDays(today, -1) ? 'Yesterday' : formatDayLabel(day, { weekday: 'short' });
  const affirmation = AFFIRMATIONS[Math.abs(day.split('-').reduce((n, x) => n * 31 + Number(x), 7)) % AFFIRMATIONS.length];
  const mode = state.dayModes[day] ?? state.settings.mode;
  return (
    <div className="daypage">
      <nav className="datenav" aria-label="Choose a day">
        <button type="button" className="btn" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>‹</button>
        <button type="button" className="btn" disabled={day === today} onClick={() => setDay(today)}>Today</button>
        <button type="button" className="btn" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>›</button>
        <label className="field inline compact"><span className="sr">Go to date</span><input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        <span className="pill">{label} · {mode === 'recovery' ? 'Recovery day' : mode === 'essential' ? 'Essential day' : 'Executive day'}</span>
      </nav>
      <p className="script" aria-hidden="true">{affirmation}</p>
      <Priorities day={day} />
      <div className="day-two">
        <Schedule day={day} />
        <div className="col">
          <Checklist day={day} />
          <SelfCare day={day} />
          <Trackers day={day} />
          <Meals day={day} />
          <Reflection day={day} />
        </div>
      </div>
      <Card id={`notes-${day}`} title="Brain dump">
        <NotePage pageKey={`d:${day}`} label="Brain dump for this day" minRows={10} />
      </Card>
    </div>
  );
}

/** Small "Edit / Done" switch: Remove buttons and length pickers show only while editing, so the page stays calm. */
function EditToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return <button type="button" className="linkish" aria-pressed={on} onClick={() => set(!on)}>{on ? 'Done editing' : 'Edit'}</button>;
}

function Priorities({ day }: { day: DayKey }) {
  const { state, update, announce } = useStore();
  const view = topThreeView(state, day);
  const [edit, setEdit] = useState(false);
  const full = view.length >= 3;
  const candidates = useMemo(() => state.tasks.filter((t) => t.status === 'open' && (t.scheduledDay === day || t.scheduledDay === null) && !view.some((v) => v.id === t.id)), [state.tasks, day, view]);
  return (
    <Card id={`top3-${day}`} title="Top 3 priorities" action={view.length > 0 ? <EditToggle on={edit} set={setEdit} /> : undefined}>
      {view.length === 0 && <p className="empty">Nothing chosen yet. Pick up to three below.</p>}
      <ol className="lines-list">
        {view.map((t, i) => (
          <li key={t.id} className="line-row">
            <span className="num" aria-hidden="true">{i + 1}</span>
            <button type="button" className={t.status === 'done' ? 'tick on' : 'tick'} aria-pressed={t.status === 'done'} onClick={() => update((s, c) => (t.status === 'done' ? reopenTask(s, t.id) : completeTask(s, t.id, c.today)))}>
              <span className="tick-dot" aria-hidden="true" />
              <span className={t.status === 'done' ? 'tick-text done' : 'tick-text'}>{t.title}</span>
            </button>
            {edit && <button type="button" className="btn small" aria-label={`Remove from top three: ${t.title}`} onClick={() => update((s) => removeFromTopThree(s, day, t.id))}>Remove</button>}
          </li>
        ))}
        {Array.from({ length: Math.max(0, 3 - view.length) }, (_, i) => <li key={`e${i}`} className="line-row blank"><span className="num" aria-hidden="true">{view.length + i + 1}</span></li>)}
      </ol>
      {!full && candidates.length > 0 && (
        <label className="field inline compact">
          <span>Add a priority</span>
          <select value="" onChange={(e) => { const id = e.target.value; if (!id) return; update((s) => addToTopThree(s.tasks.find((t) => t.id === id)?.scheduledDay === null ? scheduleTask(s, id, day) : s, day, id)); announce('Added to top three'); }}>
            <option value="">Choose a task…</option>
            {candidates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
      )}
    </Card>
  );
}

function Checklist({ day }: { day: DayKey }) {
  const { state, update, announce, uid } = useStore();
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(false);
  const items = state.checklist.filter((c) => c.day === day);
  const prog = checklistProgress(items);
  const dayTasks = tasksOn(state, day).filter((t) => !state.topThree[day]?.includes(t.id));
  const add = (title: string) => {
    update((s) => addChecklistItem(s, { id: uid('c'), day, title }));
    announce(`Added ${title}`);
  };
  return (
    <Card id={`check-${day}`} title="Get it done" action={items.length > 0 ? <EditToggle on={edit} set={setEdit} /> : undefined}>
      <div className="progress-row"><progress max={Math.max(prog.total, 1)} value={prog.done} aria-label="Checklist progress" /><span>{prog.done} of {prog.total}</span></div>
      <ul className="lines-list">
        {items.map((c) => (
          <li key={c.id} className="line-row">
            <TickRow label={c.title} done={c.done} onToggle={() => update((s) => toggleChecklistItem(s, c.id))} />
            {edit && <button type="button" className="btn small" aria-label={`Remove from checklist: ${c.title}`} onClick={() => update((s) => removeChecklistItem(s, c.id))}>Remove</button>}
          </li>
        ))}
        {dayTasks.map((t) => (
          <li key={t.id} className="line-row">
            <TickRow label={t.title} done={t.status === 'done'} hint="Task" onToggle={() => update((s, c) => (t.status === 'done' ? reopenTask(s, t.id) : completeTask(s, t.id, c.today)))} />
          </li>
        ))}
        {items.length + dayTasks.length === 0 && <li className="line-row blank"><span className="empty">Nothing on the list yet.</span></li>}
      </ul>
      <details className="addmenu">
        <summary>Add</summary>
        <div className="addmenu-body">
      {state.routines.length > 0 && (
        <fieldset className="choices">
          <legend>Add a routine</legend>
          <div className="choice-row">
            {state.routines.map((r) => {
              const applied = routineApplied(state, r.id, day);
              return <button key={r.id} type="button" className={applied ? 'choice on' : 'choice'} aria-pressed={applied} disabled={applied} onClick={() => { update((s) => applyRoutine(s, r.id, day)); announce(`${r.title} added`); }}>{r.title}</button>;
            })}
          </div>
        </fieldset>
      )}
      <fieldset className="choices">
        <legend>Quick add</legend>
        <div className="choice-row">
          {QUICK_ITEMS.map((q) => <button key={q} type="button" className="choice" onClick={() => add(q)}>+ {q}</button>)}
        </div>
      </fieldset>
      <form className="row form-row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { add(text); setText(''); } }}>
        <label className="field inline compact"><span>Something else</span><input type="text" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} autoComplete="off" enterKeyHint="done" /></label>
        <button type="submit" className="btn" disabled={!text.trim()}>Add</button>
      </form>
        </div>
      </details>
    </Card>
  );
}

function SelfCare({ day }: { day: DayKey }) {
  const { state, update } = useStore();
  const page = dayPageOf(state, day);
  return (
    <Card id={`self-${day}`} title="Self-care and habits" fold>
      <ul className="lines-list">
        {SELF_CARE.map((x) => <li key={x.id} className="line-row"><TickRow label={x.label} done={page.selfCare.includes(x.id)} onToggle={() => update((s) => toggleSelfCare(s, day, x.id))} /></li>)}
      </ul>
      {state.habits.length > 0 && (
        <>
          <h3 className="mini">Habits</h3>
          <ul className="lines-list">
            {state.habits.map((h) => <li key={h.id} className="line-row"><TickRow label={h.title} done={habitDone(state, day, h.id)} onToggle={() => update((s) => toggleHabit(s, day, h.id))} /></li>)}
          </ul>
        </>
      )}
    </Card>
  );
}

function Schedule({ day }: { day: DayKey }) {
  const { state, update, announce, uid } = useStore();
  const [all, setAll] = useState(false);
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [dur, setDur] = useState(60);
  const [minute, setMinute] = useState(0);
  const [text, setText] = useState('');
  const tz = state.settings.timeZone;
  const events = agendaFor(state, day);
  const blocks = state.blocks.filter((b) => b.day === day).sort((a, b) => a.startMin - b.startMin);
  const startH = all ? Math.floor(state.settings.dayBoundaryMinutes / 60) : 6;
  const endH = all ? startH + 23 : 22;
  const hours = Array.from({ length: endH - startH + 1 }, (_, i) => startH + i);
  const evAt = (h: number) => events.filter((e) => Math.floor(slotMinutes(e.startTs, day, tz) / 60) === h);
  const bkAt = (h: number) => blocks.filter((b) => Math.floor(b.startMin / 60) === h);
  const eventSpans = events.map((e) => ({ startMin: slotMinutes(e.startTs, day, tz), endMin: Math.max(slotMinutes(e.endTs, day, tz), slotMinutes(e.startTs, day, tz) + 1), title: e.title }));
  const taskChoices = state.tasks.filter((t) => t.status === 'open' && (t.scheduledDay === day || t.scheduledDay === null)).slice(0, 8);
  const outside = events.filter((e) => { const h = Math.floor(slotMinutes(e.startTs, day, tz) / 60); return h < startH || h > endH; });
  const create = (title: string, h: number, extra: { taskId?: string; routineId?: string } = {}) => {
    update((s) => {
      let next = addBlock(s, { id: uid('k'), day, startMin: h * 60 + minute, durMin: dur, title, taskId: extra.taskId ?? null, routineId: extra.routineId ?? null });
      if (extra.taskId && next.tasks.find((t) => t.id === extra.taskId)?.scheduledDay === null) next = scheduleTask(next, extra.taskId, day);
      return next;
    });
    announce(`Added ${title} at ${minuteLabel(h * 60 + minute)}`);
    setOpen(null);
    setText('');
  };
  return (
    <Card id={`sched-${day}`} title="Schedule" action={<span className="card-actions"><EditToggle on={edit} set={setEdit} /><button type="button" className="linkish" aria-pressed={all} onClick={() => setAll(!all)}>{all ? 'Show 6 AM to 10 PM' : 'Show all hours'}</button></span>}>
      <p className="hint">Tap an hour to add something.</p>
      {outside.length > 0 && (
        <p className="hint">Also today, outside these hours: {outside.map((e) => `${e.title} (${formatClock(e.startTs, tz)})`).join(', ')}.</p>
      )}
      <ol className="hours">
        {hours.map((h) => {
          const evs = evAt(h);
          const bks = bkAt(h);
          return (
            <li key={h} className="hour" data-hour={h}>
              <div className="hour-row">
                <button type="button" className="hour-label hour-btn" aria-label={`Add to ${hourLabel(h)}`} aria-expanded={open === h} onClick={() => { setOpen(open === h ? null : h); setMinute(0); }}>{hourLabel(h)}</button>
                <div className="hour-body">
                  {evs.map((e) => (
                    <p key={e.id} className="slot event"><span className="tag">Event</span> {formatClock(e.startTs, tz)} {e.title}{e.urgent ? ' (urgent)' : ''}</p>
                  ))}
                  {bks.map((b) => {
                    const others = [...eventSpans, ...blocks.filter((x) => x.id !== b.id).map((x) => ({ startMin: x.startMin, endMin: x.startMin + x.durMin, title: x.title }))];
                    const clash = overlapsOf(b.startMin, b.startMin + b.durMin, others);
                    return (
                      <div key={b.id} className="slot block">
                        <TickRow label={`${minuteLabel(b.startMin)} ${b.title}`} done={b.done} onToggle={() => update((s, c) => toggleBlock(s, b.id, c.today))} />
                        {edit && <label className="field inline compact"><span className="sr">Length of {b.title}</span>
                          <select value={b.durMin} onChange={(e) => update((s) => setBlockDuration(s, b.id, Number(e.target.value)))}>
                            {[...new Set([...DURATIONS, b.durMin])].sort((a, z) => a - z).map((d) => <option key={d} value={d}>{d} min</option>)}
                          </select>
                        </label>}
                        {edit && <button type="button" className="btn small" aria-label={`Remove block: ${b.title}`} onClick={() => update((s) => removeBlock(s, b.id))}>Remove</button>}
                        {clash.length > 0 && <p className="hint">Overlaps: {clash.join(', ')}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
              {open === h && (
                <div className="adder">
                  <div className="row">
                    <label className="field inline compact"><span>Starts</span>
                      <select value={minute} onChange={(e) => setMinute(Number(e.target.value))}>{[0, 15, 30, 45].map((m) => <option key={m} value={m}>{minuteLabel(h * 60 + m)}</option>)}</select>
                    </label>
                    <label className="field inline compact"><span>Length</span>
                      <select value={dur} onChange={(e) => setDur(Number(e.target.value))}>{DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}</select>
                    </label>
                  </div>
                  {taskChoices.length > 0 && (
                    <fieldset className="choices"><legend>A task</legend>
                      <div className="choice-row">{taskChoices.map((t) => <button key={t.id} type="button" className="choice" onClick={() => create(t.title, h, { taskId: t.id })}>{t.title}</button>)}</div>
                    </fieldset>
                  )}
                  {state.routines.length > 0 && (
                    <fieldset className="choices"><legend>A routine</legend>
                      <div className="choice-row">{state.routines.map((r) => <button key={r.id} type="button" className="choice" onClick={() => create(r.title, h, { routineId: r.id })}>{r.title}</button>)}</div>
                    </fieldset>
                  )}
                  <fieldset className="choices"><legend>Quick block</legend>
                    <div className="choice-row">{QUICK_BLOCKS.map((q) => <button key={q} type="button" className="choice" onClick={() => create(q, h)}>{q}</button>)}</div>
                  </fieldset>
                  <form className="row form-row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) create(text, h); }}>
                    <label className="field inline compact"><span>Something else</span><input type="text" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} autoComplete="off" enterKeyHint="done" /></label>
                    <button type="submit" className="btn" disabled={!text.trim()}>Add</button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function Trackers({ day }: { day: DayKey }) {
  const { state, update } = useStore();
  const ci = state.checkins[day];
  const w = state.wellness[day] ?? EMPTY_WELLNESS;
  return (
    <Card id={`track-${day}`} title="Mood, energy and water" fold>
      <MoodFaces name={`mood-${day}`} value={ci ? ci.mood : null} onChange={(n) => update((s) => setCheckIn(s, day, { mood: n }))} />
      <Battery name={`energy-${day}`} value={ci ? ci.energy : null} onChange={(n) => update((s) => setCheckIn(s, day, { energy: n }))} />
      <Glasses value={w.waterGlasses} onChange={(n) => update((s) => setWellness(s, day, { waterGlasses: n }))} />
    </Card>
  );
}

function Meals({ day }: { day: DayKey }) {
  const { state, update } = useStore();
  const page = dayPageOf(state, day);
  return (
    <Card id={`meals-${day}`} title="Meal plan" fold>
      {MEAL_SLOTS.map((slot: MealSlot) => (
        <Choices key={slot} legend={slot[0].toUpperCase() + slot.slice(1)} options={MEAL_CHOICES[slot]} chosen={page.meals[slot] ? [page.meals[slot]] : []} onPick={(v) => update((s) => setMeal(s, day, slot, v))} />
      ))}
    </Card>
  );
}

function Reflection({ day }: { day: DayKey }) {
  const { state, update } = useStore();
  const page = dayPageOf(state, day);
  const [custom, setCustom] = useState('');
  const [customT, setCustomT] = useState('');
  return (
    <Card id={`reflect-${day}`} title="Gratitude, win and tomorrow" fold>
      <Choices legend="Word for today" options={WORD_CHOICES} chosen={page.word ? [page.word] : []} max={1} onPick={(v) => update((s) => setWord(s, day, v))} />
      <Choices legend="Today I am grateful for (up to three)" options={[...new Set([...GRATITUDE_CHOICES, ...page.gratitude])]} chosen={page.gratitude} max={3} onPick={(v) => update((s) => toggleGratitude(s, day, v))} />
      <form className="row form-row" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { update((s) => toggleGratitude(s, day, custom)); setCustom(''); } }}>
        <label className="field inline compact"><span>Add your own</span><input type="text" value={custom} maxLength={80} onChange={(e) => setCustom(e.target.value)} autoComplete="off" /></label>
        <button type="submit" className="btn" disabled={!custom.trim()}>Add</button>
      </form>
      <label className="field"><span>Today’s win</span><input className="lined-input" type="text" value={page.win} maxLength={200} onChange={(e) => update((s) => setWin(s, day, e.target.value))} autoComplete="off" /></label>
      <Choices legend="Tomorrow I will (up to three)" options={[...new Set([...TOMORROW_CHOICES, ...page.tomorrow])]} chosen={page.tomorrow} max={3} onPick={(v) => update((s) => toggleTomorrow(s, day, v))} />
      <form className="row form-row" onSubmit={(e) => { e.preventDefault(); if (customT.trim()) { update((s) => toggleTomorrow(s, day, customT)); setCustomT(''); } }}>
        <label className="field inline compact"><span>Add your own</span><input type="text" value={customT} maxLength={80} onChange={(e) => setCustomT(e.target.value)} autoComplete="off" /></label>
        <button type="submit" className="btn" disabled={!customT.trim()}>Add</button>
      </form>
    </Card>
  );
}
