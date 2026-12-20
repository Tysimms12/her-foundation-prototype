import { useState } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { addTask, archiveTask, completeTask, keepTask, masterList, newTask, reopenTask, rescheduleTask, reviewQueue, scheduleTask, tasksOn } from '../domain/tasks';
import { addDays } from '../domain/time';
import type { Task } from '../domain/types';

export function Plan() {
  const { state, today, update, announce, uid } = useStore();
  const [title, setTitle] = useState('');
  const [essential, setEssential] = useState(false);
  const [when, setWhen] = useState<'today' | 'tomorrow' | 'list'>('today');
  const todays = tasksOn(state, today);
  const master = masterList(state);
  const review = reviewQueue(state);

  const add = () => {
    const t = title.trim();
    if (!t) return;
    const day = when === 'today' ? today : when === 'tomorrow' ? addDays(today, 1) : null;
    update((s, c) => addTask(s, newTask({ id: uid('t'), title: t.slice(0, 200), essential, scheduledDay: day, createdDay: c.today, recoveryOk: false })));
    announce(`Added task ${t}`);
    setTitle('');
  };

  const Row = ({ t }: { t: Task }) => (
    <li className="row">
      <span className={t.status === 'done' ? 'grow done' : 'grow'}>
        {t.title}
        {t.essential && <span className="tag"> Essential</span>}
        {t.status === 'done' && <span className="hint"> (done)</span>}
        {t.postponeCount > 0 && t.status === 'open' && <span className="hint"> moved {t.postponeCount}×</span>}
      </span>
      <span className="actions">
        {t.status === 'done' ? (
          <button type="button" className="btn" onClick={() => update((s) => reopenTask(s, t.id))}>Reopen</button>
        ) : (
          <>
            <button type="button" className="btn primary" aria-label={`Done: ${t.title}`} onClick={() => { update((s, c) => completeTask(s, t.id, c.today)); announce(`Completed ${t.title}`); }}>Done</button>
            {t.scheduledDay === today ? (
              <button type="button" className="btn" aria-label={`Tomorrow: ${t.title}`} onClick={() => { update((s, c) => rescheduleTask(s, t.id, addDays(c.today, 1))); announce(`${t.title} moved to tomorrow`); }}>Tomorrow</button>
            ) : (
              <button type="button" className="btn" aria-label={`Today: ${t.title}`} onClick={() => { update((s, c) => scheduleTask(s, t.id, c.today)); announce(`${t.title} scheduled for today`); }}>Today</button>
            )}
          </>
        )}
      </span>
    </li>
  );

  return (
    <div className="grid">
      <Card id="add-task" title="Add a task">
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="field"><span>Task</span><input type="text" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" enterKeyHint="done" /></label>
          <fieldset className="scale">
            <legend>When</legend>
            <div className="scale-row">
              {([['today', 'Today'], ['tomorrow', 'Tomorrow'], ['list', 'Master list']] as const).map(([v, label]) => (
                <label key={v} className={when === v ? 'chip on' : 'chip'}><input type="radio" name="when" checked={when === v} onChange={() => setWhen(v)} /><span>{label}</span></label>
              ))}
            </div>
          </fieldset>
          <label className="check"><input type="checkbox" checked={essential} onChange={(e) => setEssential(e.target.checked)} /><span>Essential (carries forward if unfinished)</span></label>
          <button type="submit" className="btn primary">Add task</button>
        </form>
      </Card>

      {review.length > 0 && (
        <Card id="review" title="Needs a decision">
          <p className="hint">These were moved several times. Keep, put back on the list, or archive. Archiving never counts against you.</p>
          <ul className="list">
            {review.map((t) => (
              <li key={t.id} className="row">
                <span className="grow">{t.title} <span className="hint">moved {t.postponeCount}×</span></span>
                <span className="actions">
                  <button type="button" className="btn" aria-label={`Keep: ${t.title}`} onClick={() => update((s) => keepTask(s, t.id))}>Keep</button>
                  <button type="button" className="btn" aria-label={`Archive: ${t.title}`} onClick={() => update((s) => archiveTask(s, t.id))}>Archive</button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card id="today-tasks" title="Today’s tasks">
        {todays.length === 0 ? <p className="empty">No tasks scheduled today.</p> : <ul className="list">{todays.map((t) => <Row key={t.id} t={t} />)}</ul>}
      </Card>

      <Card id="master" title="Master list">
        {master.length === 0 ? <p className="empty">Nothing waiting.</p> : <ul className="list">{master.map((t) => <Row key={t.id} t={t} />)}</ul>}
      </Card>
    </div>
  );
}
