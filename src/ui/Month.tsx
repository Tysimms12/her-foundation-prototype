import { Card } from './bits';
import { useStore } from './store';
import { NotePage } from './NotePage';
import { addMonths, daySummary, describeDay, firstOfMonth, monthMatrix, weekdayNames } from '../domain/calendar';
import { formatDayLabel, type DayKey } from '../domain/time';
import { formatMoney } from '../domain/finance';

export const monthLabel = (anchor: DayKey): string => formatDayLabel(firstOfMonth(anchor), { month: 'long', year: 'numeric' });

export function Month({ anchor, setAnchor, viewDay, openDay }: { anchor: DayKey; setAnchor: (d: DayKey) => void; viewDay: DayKey; openDay: (d: DayKey) => void }) {
  const { state, today } = useStore();
  const ws = state.settings.weekStartsOn;
  const weeks = monthMatrix(anchor, ws);
  const names = weekdayNames(ws);
  const long = weekdayNames(ws, 'long');
  const month = firstOfMonth(anchor);
  const monthBills = state.bills.filter((b) => b.dueDay.startsWith(month.slice(0, 7)) && b.status !== 'skipped').sort((a, b) => (a.dueDay < b.dueDay ? -1 : 1));
  return (
    <div className="monthpage">
      <nav className="datenav" aria-label="Choose a month">
        <button type="button" className="btn" aria-label="Previous month" onClick={() => setAnchor(addMonths(anchor, -1))}>‹</button>
        <button type="button" className="btn" onClick={() => setAnchor(firstOfMonth(today))}>This month</button>
        <button type="button" className="btn" aria-label="Next month" onClick={() => setAnchor(addMonths(anchor, 1))}>›</button>
      </nav>
      <div className="month-cols">
        <Card id="month-grid" title={monthLabel(month)}>
          <table className="cal">
            <caption className="sr">{monthLabel(month)}. Choose a day to open its page.</caption>
            <thead>
              <tr>{names.map((n, i) => <th key={n + i} scope="col" abbr={long[i]}>{n}</th>)}</tr>
            </thead>
            <tbody>
              {weeks.map((row) => (
                <tr key={row[0].day}>
                  {row.map(({ day, inMonth }) => {
                    const sum = daySummary(state, day);
                    const label = describeDay(sum, formatDayLabel(day));
                    const cls = ['cell', inMonth ? '' : 'out', day === today ? 'today' : '', day === viewDay ? 'picked' : ''].join(' ').replace(/\s+/g, ' ').trim();
                    return (
                      <td key={day} className={cls}>
                        <button type="button" aria-label={`${label}${day === today ? ' (today)' : ''}`} aria-current={day === today ? 'date' : undefined} onClick={() => openDay(day)}>
                          <span className="dnum">{Number(day.slice(8))}</span>
                          <span className="marks" aria-hidden="true">
                            {sum.events.length > 0 && <i className="m-event" />}
                            {sum.tasks.length > 0 && <i className="m-task" />}
                            {sum.bills.length > 0 && <i className="m-bill" />}
                            {sum.hasJournal && <i className="m-note" />}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="legend" aria-hidden="true"><i className="m-event" /> event <i className="m-task" /> task <i className="m-bill" /> bill due <i className="m-note" /> journal</p>
        </Card>
        <div className="col">
          <Card id="month-bills" title="Bills due this month">
            {monthBills.length === 0 ? <p className="empty">None this month.</p> : (
              <ul className="lines-list">
                {monthBills.map((b) => (
                  <li key={b.id} className="line-row">
                    <button type="button" className="linkish" onClick={() => openDay(b.dueDay)}>{formatDayLabel(b.dueDay, { month: 'short', day: 'numeric' })}</button>
                    <span className="grow">{b.payee}{b.status === 'paid' ? ' (paid)' : ''}</span>
                    <span>{b.amountCents === null ? 'not entered' : formatMoney(b.amountCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card id="month-notes" title="Notes for the month">
            <NotePage pageKey={`m:${month.slice(0, 7)}`} label={`Notes for ${monthLabel(month)}`} minRows={7} />
          </Card>
        </div>
      </div>
    </div>
  );
}
