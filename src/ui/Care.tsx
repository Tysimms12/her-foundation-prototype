import { Card } from './bits';
import { useStore } from './store';
import { isScoredDay, setInstanceStatus, scoreItemsForDay } from '../domain/commitments';
import { scoreItems } from '../domain/score';
import { PANEL_PLANS } from '../domain/modes';
import { modeOn } from '../domain/state';
import { CATEGORIES } from '../domain/types';

const CATEGORY_LABEL: Record<string, string> = { finance: 'Finance', consistency: 'Consistency', responsibilities: 'Responsibilities', projects: 'Projects', selfcare: 'Self-care', education: 'Education' };
const STATUS_LABEL: Record<string, string> = { pending: 'To do', done: 'Done', missed: 'Missed', excused: 'Excused', optedOut: 'Opted out', noData: 'No data' };

export function Care() {
  const { state, today, update, announce } = useStore();
  const mode = modeOn(state, today);
  const byId = new Map(state.templates.map((t) => [t.id, t]));
  const doneCount = scoreItemsForDay(state, today).filter((i) => i.status === 'done').length;
  const todays = state.instances.filter((i) => i.day === today);
  const result = scoreItems(scoreItemsForDay(state, today), state.settings.weights);
  return (
    <div className="grid">
      <Card id="routines" title="Today’s commitments">
        <p className="hint">{PANEL_PLANS[mode].label} mode. Commitments outside this mode are shown as not applicable and never count against you.</p>
        <ul className="list">
          {todays.map((i) => {
            const t = byId.get(i.commitmentId);
            if (!t) return null;
            const applicable = t.tiers.includes(mode);
            return (
              <li key={i.id} className="row wrap">
                <span className="grow">
                  {t.title} <span className="hint">{CATEGORY_LABEL[t.category]} · {applicable ? STATUS_LABEL[i.status] : 'Not applicable in this mode'}</span>
                </span>
                {applicable && (
                  <span className="actions">
                    {i.status === 'done' ? (
                      <button type="button" className="btn" aria-label={`Undo: ${t.title}`} onClick={() => update((s) => setInstanceStatus(s, i.id, 'pending'))}>Undo</button>
                    ) : (
                      <button type="button" className="btn primary" aria-label={`Done: ${t.title}`} onClick={() => { update((s) => setInstanceStatus(s, i.id, 'done')); announce(`${t.title} done`); }}>Done</button>
                    )}
                    {i.status === 'excused' ? (
                      <button type="button" className="btn" aria-label={`Undo excuse: ${t.title}`} onClick={() => update((s) => setInstanceStatus(s, i.id, 'pending'))}>Undo excuse</button>
                    ) : i.status !== 'done' && (
                      <button type="button" className="btn" aria-label={`Excuse: ${t.title}`} onClick={() => { update((s) => setInstanceStatus(s, i.id, 'excused')); announce(`${t.title} excused. It will not count against you.`); }}>Excuse</button>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card id="score" title="Commitment score">
        {!isScoredDay(state, today) ? (
          <p className="empty" data-testid="score-detail">Recovery days are not scored. Nothing you do or skip today counts for or against you.</p>
        ) : result.displayed === null ? (
          <p className="empty">Not scored. Nothing is eligible today. This is not a zero.</p>
        ) : doneCount === 0 ? (
          <p className="empty" data-testid="score-detail">Nothing checked off yet, so no score is shown. It is a preview until the day closes.</p>
        ) : (
          <p className="big" data-testid="score-detail">{result.displayed} <span>{result.level} (preview, final when the day closes)</span></p>
        )}
        {isScoredDay(state, today) && (
          <p className="progress-row">
            <progress value={doneCount} max={Math.max(1, result.categories.reduce((n, c) => n + c.eligible, 0))} aria-label="Commitments done today" />
            <span>{doneCount} of {result.categories.reduce((n, c) => n + c.eligible, 0)} done</span>
          </p>
        )}
        <table className="table">
          <caption className="sr">Score by category</caption>
          <thead><tr><th scope="col">Category</th><th scope="col">Done</th><th scope="col">Weight</th></tr></thead>
          <tbody>
            {CATEGORIES.map((c) => {
              const row = result.categories.find((x) => x.category === c)!;
              return <tr key={c}><th scope="row">{CATEGORY_LABEL[c]}</th><td>{row.eligible === 0 ? 'Nothing eligible' : `${row.done} of ${row.eligible}`}</td><td>{row.included ? `${row.weight}` : 'Left out'}</td></tr>;
            })}
          </tbody>
        </table>
        <p className="hint">Excused, opted-out and not-applicable items are left out. Weights are rebalanced across the categories that have something eligible.</p>
      </Card>
    </div>
  );
}
