import { useState } from 'react';
import { Card, EditToggle, Scale, Stepper } from './bits';
import { useStore } from './store';
import { agendaFor, PANEL_PLANS } from '../domain/modes';
import { addToTopThree, completeTask, moveInTopThree, removeFromTopThree, reopenTask, tasksOn, topThreeIsFull, topThreeView } from '../domain/tasks';
import { snapshot, formatMoney } from '../domain/finance';
import { addNote, noteToTask, removeNote, setCheckIn, setWellness, EMPTY_CHECKIN, EMPTY_WELLNESS } from '../domain/journal';
import { formatClock, dayKeyOf } from '../domain/time';
import { modeOn } from '../domain/state';
import { isScoredDay, scoreItemsForDay } from '../domain/commitments';
import { scoreItems } from '../domain/score';
import type { Tab } from './App';

export function Dashboard({ go }: { go: (t: Tab) => void }) {
  const { state, today } = useStore();
  const mode = modeOn(state, today);
  const plan = PANEL_PLANS[mode];
  return (
    <div className="grid">
      <Agenda />
      <TopThree />
      <MoneySnapshot go={go} />
      <Wellness />
      <CheckIn />
      <BrainDump collapsed={plan.brainDumpCollapsed} />
    </div>
  );
}

function Agenda() {
  const { state, today, nowTs } = useStore();
  const tz = state.settings.timeZone;
  const items = agendaFor(state, today);
  const mode = modeOn(state, today);
  return (
    <Card id="agenda" title="Agenda">
      {items.length === 0 ? (
        <p className="empty">Nothing scheduled that fits {PANEL_PLANS[mode].label} mode today.</p>
      ) : (
        <ul className="list">
          {items.map((e) => {
            const endsLater = dayKeyOf(e.endTs, tz, state.settings.dayBoundaryMinutes) !== today && e.endTs !== e.startTs;
            const past = e.endTs < nowTs;
            return (
              <li key={e.id} className={past ? 'row past' : 'row'}>
                <span className="time">{e.startTs === e.endTs ? formatClock(e.startTs, tz) : `${formatClock(e.startTs, tz)} to ${formatClock(e.endTs, tz)}`}</span>
                <span className="grow">
                  {e.title}
                  {e.urgent && <strong className="tag"> Urgent</strong>}
                  {endsLater && <span className="hint"> (ends the next morning)</span>}
                  {past && <span className="hint"> (finished)</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TopThree() {
  const { state, today, update, announce } = useStore();
  const view = topThreeView(state, today);
  const full = topThreeIsFull(state, today);
  const stored = (state.topThree[today] ?? []).length;
  const hidden = Math.max(0, stored - view.length);
  const inList = new Set(state.topThree[today] ?? []);
  const plan = PANEL_PLANS[modeOn(state, today)];
  const candidates = tasksOn(state, today).filter((t) => t.status === 'open' && !inList.has(t.id) && plan.topThreeEligible(t));
  const [edit, setEdit] = useState(false);
  return (
    <Card id="top3" title="Top three" action={view.length > 0 ? <EditToggle on={edit} set={setEdit} /> : undefined}>
      {view.length === 0 ? <p className="empty">Choose up to three things that matter most today.</p> : (
        <ol className="list numbered">
          {view.map((t, i) => (
            <li key={t.id} className="row">
              <span className={t.status === 'done' ? 'grow done' : 'grow'}>
                {t.title}
                {t.status === 'done' && <span className="hint"> (done)</span>}
                {t.postponeCount > 0 && t.status !== 'done' && <span className="hint"> (moved {t.postponeCount}×)</span>}
              </span>
              <span className="actions">
                {t.status === 'done' ? (
                  <button type="button" className="btn" aria-label={`Undo: ${t.title}`} onClick={() => { update((s) => reopenTask(s, t.id)); announce(`Reopened ${t.title}`); }}>Undo</button>
                ) : (
                  <button type="button" className="btn primary" aria-label={`Done: ${t.title}`} onClick={() => { update((s, c) => completeTask(s, t.id, c.today)); announce(`Completed ${t.title}`); }}>Done</button>
                )}
                {edit && <button type="button" className="btn icon" aria-label={`Move up: ${t.title}`} disabled={i === 0} onClick={() => { update((s, c) => moveInTopThree(s, c.today, t.id, -1)); announce(`${t.title} moved to position ${i}`); }}>↑</button>}
                {edit && <button type="button" className="btn icon" aria-label={`Move down: ${t.title}`} disabled={i === view.length - 1} onClick={() => { update((s, c) => moveInTopThree(s, c.today, t.id, 1)); announce(`${t.title} moved to position ${i + 2}`); }}>↓</button>}
                {edit && <button type="button" className="btn icon" aria-label={`Remove from top three: ${t.title}`} onClick={() => { update((s, c) => removeFromTopThree(s, c.today, t.id)); announce(`Removed ${t.title} from top three`); }}>×</button>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {view.length > 0 && (
        <p className="progress-row">
          <progress value={view.filter((t) => t.status === 'done').length} max={view.length} aria-label="Top three done" />
          <span>{view.filter((t) => t.status === 'done').length} of {view.length} done</span>
        </p>
      )}
      {hidden > 0 && <p className="hint">{hidden} saved {hidden === 1 ? 'item is' : 'items are'} hidden in {plan.label} mode. Nothing was removed.</p>}
      {!full && candidates.length > 0 && (
        <label className="field">
          <span>Add from today’s tasks</span>
          <select value="" onChange={(e) => { const id = e.target.value; if (id) { update((s, c) => addToTopThree(s, c.today, id)); announce('Added to top three'); } }}>
            <option value="">Choose a task…</option>
            {candidates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
      )}
      {full && <p className="hint">Your top three is full. Remove one to add another.</p>}
    </Card>
  );
}

function MoneySnapshot({ go }: { go: (t: Tab) => void }) {
  const { state, today } = useStore();
  if (!state.settings.financeEnabled) {
    return (
      <Card id="money-snap" title="Money snapshot">
        <p className="empty">Money tracking is turned off. Your saved bills are kept. You can turn it on in More.</p>
      </Card>
    );
  }
  const snap = snapshot(state, today);
  const next = [...snap.overdue, ...snap.urgent, ...snap.upcoming][0];
  return (
    <Card id="money-snap" title="Money snapshot" action={<button type="button" className="btn link" onClick={() => go('money')}>Bill Priority Center</button>}>
      <dl className="facts">
        <div><dt>Available</dt><dd>{formatMoney(snap.availableCents)}</dd></div>
        <div><dt>Bills due by {snap.nextPayday ? 'payday' : 'two weeks'}</dt><dd>{formatMoney(snap.committedCents)}{snap.unknownAmountCount > 0 && <span className="hint"> plus {snap.unknownAmountCount} without an amount</span>}</dd></div>
        <div><dt>{snap.leftIsPartial ? 'Left so far' : 'Left'}</dt><dd>{formatMoney(snap.leftCents)}</dd></div>
      </dl>
      {snap.overdue.length > 0 && <p className="alert" role="status">{snap.overdue.length} overdue {snap.overdue.length === 1 ? 'bill' : 'bills'}: {snap.overdue.map((c) => c.bill.payee).join(', ')}</p>}
      {next && snap.overdue.length === 0 && <p>Next: {next.bill.payee}, due {next.daysUntilDue === 0 ? 'today' : `in ${next.daysUntilDue} ${next.daysUntilDue === 1 ? 'day' : 'days'}`}.</p>}
    </Card>
  );
}

function Wellness() {
  const { state, today, update } = useStore();
  const w = state.wellness[today] ?? EMPTY_WELLNESS;
  return (
    <Card id="wellness" title="Wellness">
      <Stepper label="Water" value={w.waterGlasses} onChange={(n) => update((s, c) => setWellness(s, c.today, { waterGlasses: n }))} />
      <Stepper label="Meals" value={w.meals} max={10} onChange={(n) => update((s, c) => setWellness(s, c.today, { meals: n }))} />
      <label className="field inline">
        <span>Sleep, hours</span>
        <input type="number" inputMode="decimal" min={0} max={24} step={0.25} value={w.sleepHours ?? ''} placeholder="Not logged"
          onChange={(e) => update((s, c) => setWellness(s, c.today, { sleepHours: e.target.value === '' ? null : Number(e.target.value) }))} />
      </label>
      <label className="check">
        <input type="checkbox" checked={w.supplementsDone} onChange={(e) => update((s, c) => setWellness(s, c.today, { supplementsDone: e.target.checked }))} />
        <span>Supplements taken</span>
      </label>
    </Card>
  );
}

function CheckIn() {
  const { state, today, update, announce } = useStore();
  const c = state.checkins[today] ?? null;
  const v = c ?? EMPTY_CHECKIN;
  return (
    <Card id="checkin" title="Check-in">
      {!c && <p className="hint">Optional. Nothing is scored here.</p>}
      <Scale legend="Mood" name="mood" value={c ? v.mood : null} low="low" high="great" onChange={(n) => update((s, x) => setCheckIn(s, x.today, { mood: n }))} />
      <Scale legend="Energy" name="energy" value={c ? v.energy : null} low="drained" high="energized" onChange={(n) => update((s, x) => setCheckIn(s, x.today, { energy: n }))} />
      <Scale legend="Stress" name="stress" value={c ? v.stress : null} low="calm" high="overwhelmed" onChange={(n) => update((s, x) => setCheckIn(s, x.today, { stress: n }))} />
      <label className="field">
        <span>What do you need today?</span>
        <input type="text" maxLength={500} value={v.needs} onChange={(e) => update((s, x) => setCheckIn(s, x.today, { needs: e.target.value }))} onBlur={() => announce('Check-in saved')} />
      </label>
      {c && c.stress >= 4 && state.settings.mode !== 'recovery' && <p className="hint">Stress is high. Recovery mode is available at the top of this page. Switching never deletes anything.</p>}
    </Card>
  );
}

function BrainDump({ collapsed }: { collapsed: boolean }) {
  const { state, update, announce, uid } = useStore();
  const [text, setText] = useState('');
  const submit = () => {
    if (!text.trim()) return;
    update((s, c) => addNote(s, uid('n'), text, c.today));
    announce('Added to brain dump');
    setText('');
  };
  const body = (
    <>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="row form-row">
        <label className="field grow">
          <span>Capture a thought</span>
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" enterKeyHint="done" />
        </label>
        <button type="submit" className="btn primary">Add</button>
      </form>
      {state.notes.length === 0 ? <p className="empty">Empty. Type anything; sort it later.</p> : (
        <ul className="list">
          {state.notes.map((n) => (
            <li key={n.id} className="row">
              <span className="grow">{n.text}{n.taskId && <span className="hint"> (now a task)</span>}</span>
              <span className="actions">
                {!n.taskId && <button type="button" className="btn" aria-label={`Make task: ${n.text}`} onClick={() => { update((s, c) => noteToTask(s, n.id, uid('t'), c.today)); announce('Task created on the master list'); }}>Make task</button>}
                <button type="button" className="btn icon" aria-label={`Dismiss note: ${n.text}`} onClick={() => update((s) => removeNote(s, n.id))}>×</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  return (
    <Card id="braindump" title="Brain dump">
      {collapsed ? <details><summary>Open brain dump ({state.notes.length})</summary>{body}</details> : body}
    </Card>
  );
}

/**
 * Header summary. While the day is open the score is only previewed, and only after something has been
 * checked off, so a day that has just begun never reads as a failing grade.
 */
export function ScoreChip() {
  const { state, today } = useStore();
  const items = scoreItemsForDay(state, today);
  const r = scoreItems(items, state.settings.weights);
  const done = r.categories.reduce((n, c) => n + c.done, 0);
  const eligible = r.categories.reduce((n, c) => n + c.eligible, 0);
  const text = !isScoredDay(state, today) ? 'Recovery day: not scored' : eligible === 0 ? 'Nothing to score today' : done === 0 ? `0 of ${eligible} done` : `${done} of ${eligible} done · ${r.displayed} ${r.level}`;
  return <span className="chip-static" data-testid="score">{text}</span>;
}
