import { useMemo, useState } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { NoteSurface } from './NotePage';
import { Choices } from './trackers';
import { JOURNAL_PROMPTS, deleteJournalEntry, journalByDate, promptText, saveJournalEntry } from '../domain/journal';
import { addDays, formatDayLabel, keyFromParts, type DayKey } from '../domain/time';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function Journal({ day, setDay }: { day: DayKey; setDay: (d: DayKey) => void }) {
  const { state, today, update, announce, uid, theme } = useStore();
  const [y, m] = day.split('-').map(Number);
  const [draftId, setDraftId] = useState(() => uid('j'));
  const [draftPrompt, setDraftPrompt] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const all = journalByDate(state);
  const here = state.journal.filter((j) => j.day === day).sort((a, b) => a.createdTs - b.createdTs);
  const hasDraft = !state.journal.some((j) => j.id === draftId);
  const datesWithEntries = useMemo(() => new Set(state.journal.map((j) => j.day)), [state.journal]);
  const items = [
    ...here.map((j) => ({ id: j.id, text: j.text, promptId: j.promptId })),
    ...(hasDraft ? [{ id: draftId, text: '', promptId: draftPrompt }] : []),
  ];
  const themeInk = { ink: theme.ink, secondary: theme.secondary, accent: theme.accentText };
  const strip = Array.from({ length: daysInMonth(y, m) }, (_, i) => keyFromParts(y, m, i + 1));
  const jump = (month: number) => setDay(keyFromParts(y, month, Math.min(Number(day.slice(8)), daysInMonth(y, month))));

  return (
    <div className="journalpage">
      <p className="hint">Sample entries only until the privacy and recovery safeguards pass. Journal text is not encrypted yet; do not write anything real.</p>
      <nav className="month-tabs" aria-label="Journal months">
        {MONTHS.map((n, i) => (
          <button key={n} type="button" className={m === i + 1 ? 'mtab on' : 'mtab'} aria-current={m === i + 1 ? 'true' : undefined} onClick={() => jump(i + 1)}>{n}</button>
        ))}
        <span className="pill">{y}</span>
      </nav>
      <nav className="day-strip" aria-label={`Days in ${formatDayLabel(day, { month: 'long' })}`}>
        {strip.map((d) => {
          const n = Number(d.slice(8));
          return (
            <button key={d} type="button" className={['dstrip', d === day ? 'on' : '', d === today ? 'today' : '', datesWithEntries.has(d) ? 'has' : ''].join(' ').replace(/\s+/g, ' ').trim()} aria-label={`${formatDayLabel(d)}${datesWithEntries.has(d) ? ', has an entry' : ''}${d === today ? ', today' : ''}`} aria-current={d === day ? 'date' : undefined} onClick={() => setDay(d)}>
              <span>{n}</span>
            </button>
          );
        })}
      </nav>
      <nav className="datenav" aria-label="Choose a date">
        <button type="button" className="btn" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>‹</button>
        <button type="button" className="btn" disabled={day === today} onClick={() => setDay(today)}>Today</button>
        <button type="button" className="btn" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}>›</button>
        <span className="pill">{formatDayLabel(day)}</span>
      </nav>

      <p className="datefield"><span className="datelabel">Date:</span><span className="datefill">{formatDayLabel(day)}</span></p>

      <div className="journal-cols">
        <div className="col">
          {items.map((it, idx) => (
            <Card key={it.id} id={`entry-${it.id}`} title={`${formatDayLabel(day, { month: 'short', day: 'numeric' })} · entry ${idx + 1}`}>
              <details className="addmenu">
                <summary>{promptText(it.promptId) ? 'Change prompt' : 'Guided prompt (optional)'}</summary>
                <div className="addmenu-body">
                  <Choices
                    legend="Guided prompt (optional)"
                    options={JOURNAL_PROMPTS.map((p) => p.text)}
                    chosen={promptText(it.promptId) ? [promptText(it.promptId)!] : []}
                    max={1}
                    onPick={(text) => {
                      const id = JOURNAL_PROMPTS.find((p) => p.text === text)!.id;
                      const next = it.promptId === id ? null : id;
                      if (state.journal.some((j) => j.id === it.id)) update((s) => saveJournalEntry(s, { id: it.id, day, promptId: next, text: s.journal.find((j) => j.id === it.id)!.text }, Date.now()));
                      else setDraftPrompt(next);
                    }}
                  />
                </div>
              </details>
              {promptText(it.promptId) && <p className="prompt">{promptText(it.promptId)}</p>}
              <NoteSurface
                inkKey={`j:${it.id}`}
                label={`Journal entry ${idx + 1}`}
                minRows={10}
                placeholder="Write or type here"
                text={it.text}
                onText={(t) => update((s, c) => saveJournalEntry(s, { id: it.id, day, promptId: state.journal.find((j) => j.id === it.id)?.promptId ?? it.promptId, text: t }, c.nowTs))}
                themeInk={themeInk}
                announce={announce}
              />
              {state.journal.some((j) => j.id === it.id) && (
                confirmDel === it.id ? (
                  <p className="row">
                    <span className="grow">Delete this entry and its handwriting?</span>
                    <button type="button" className="btn primary" onClick={() => { update((s) => deleteJournalEntry(s, it.id)); setConfirmDel(null); announce('Entry deleted'); }}>Yes, delete</button>
                    <button type="button" className="btn" onClick={() => setConfirmDel(null)}>Cancel</button>
                  </p>
                ) : <button type="button" className="btn" onClick={() => setConfirmDel(it.id)}>Delete entry</button>
              )}
            </Card>
          ))}
          {!hasDraft && (
            <button type="button" className="btn primary" onClick={() => { setDraftId(uid('j')); setDraftPrompt(null); }}>Start another entry for this date</button>
          )}
        </div>
        <div className="col">
          <Card id="journal-recent" title="Recent entries">
            {all.length === 0 ? <p className="empty">No entries yet.</p> : (
              <ul className="lines-list">
                {all.slice(0, 8).map((j) => (
                  <li key={j.id} className="line-row">
                    <button type="button" className="linkish" onClick={() => setDay(j.day)}>{formatDayLabel(j.day, { month: 'short', day: 'numeric' })}</button>
                    <span className="grow">{j.text.slice(0, 60) || 'Handwriting only'}{j.text.length > 60 ? '…' : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
