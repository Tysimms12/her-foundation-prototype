import { useState } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import {
  LESSONS, MASTERY_PERCENT, PLACEMENT, QUIZZES, SKIP_PERCENT, applyPlacement, applyQuiz, courseProgress, gradeQuiz, nextLesson, resetAcademy,
  scorePlacement, startWithoutPlacement, type Lesson, type Question, type QuizFeedback,
} from '../domain/academy';

type View = { kind: 'home' } | { kind: 'placement' } | { kind: 'placement-result' } | { kind: 'lesson'; id: string } | { kind: 'quiz'; id: string } | { kind: 'quiz-result'; id: string; fb: QuizFeedback };

function Questions({ qs, answers, setAnswers, name }: { qs: Question[]; answers: Record<string, number>; setAnswers: (a: Record<string, number>) => void; name: string }) {
  return (
    <>
      {qs.map((q, i) => (
        <fieldset key={q.id} className="question">
          <legend><span className="num">{i + 1}.</span> {q.text}</legend>
          {q.choices.map((c, ci) => (
            <label key={c} className={answers[q.id] === ci ? 'answer on' : 'answer'}>
              <input type="radio" name={`${name}-${q.id}`} checked={answers[q.id] === ci} onChange={() => setAnswers({ ...answers, [q.id]: ci })} />
              <span>{c}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </>
  );
}

export function Academy() {
  const { state, update, announce, nowTs } = useStore();
  const [view, setView] = useState<View>({ kind: 'home' });
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const prog = courseProgress(state);
  const next = nextLesson(state);
  const lessonOf = (id: string): Lesson => LESSONS.find((l) => l.id === id)!;
  const go = (v: View) => { setAnswers({}); setView(v); window.scrollTo?.(0, 0); };

  if (view.kind === 'placement') {
    const done = PLACEMENT.every((q) => answers[q.id] !== undefined);
    return (
      <div className="academypage">
        <Card id="placement" title="Placement check">
          <p className="hint">Six quick questions. Lessons you already know are skipped. Nothing here counts against you.</p>
          <form onSubmit={(e) => { e.preventDefault(); if (!done) return; update((s) => applyPlacement(s, answers, nowTs)); announce('Placement saved'); setView({ kind: 'placement-result' }); }}>
            <Questions qs={PLACEMENT} answers={answers} setAnswers={setAnswers} name="p" />
            <p className="row">
              <button type="submit" className="btn primary" disabled={!done}>See my results</button>
              <button type="button" className="btn" onClick={() => go({ kind: 'home' })}>Back</button>
              {!done && <span className="hint">Answer all {PLACEMENT.length} to continue.</span>}
            </p>
          </form>
        </Card>
      </div>
    );
  }

  if (view.kind === 'placement-result') {
    const res = state.academy.placement ? scorePlacement(state.academy.placement.answers) : null;
    return (
      <div className="academypage">
        <Card id="placement-result" title="Your placement">
          {res?.perLesson.map((r) => (
            <p key={r.lessonId} className="result-row">
              <strong>{lessonOf(r.lessonId).title}</strong>: {r.correct} of {r.total} right ({r.percent}%).{' '}
              {r.skip ? <span className="tag">You can skip this lesson (you scored {SKIP_PERCENT}% or more).</span> : <span>Start here: take the lesson, then the quiz.</span>}
            </p>
          ))}
          <button type="button" className="btn primary" onClick={() => go({ kind: 'home' })}>Continue to my course</button>
        </Card>
      </div>
    );
  }

  if (view.kind === 'lesson') {
    const l = lessonOf(view.id);
    return (
      <div className="academypage">
        <Card id={`lesson-${l.id}`} title={l.title}>
          <p className="hint">About {l.minutes} minutes. Sample lesson.</p>
          {l.cards.map((c) => (
            <div key={c.heading} className="lesson-card">
              <h3>{c.heading}</h3>
              <p>{c.body}</p>
            </div>
          ))}
          <p className="row">
            <button type="button" className="btn primary" onClick={() => go({ kind: 'quiz', id: l.id })}>Take the quiz</button>
            <button type="button" className="btn" onClick={() => go({ kind: 'home' })}>Back to my course</button>
          </p>
        </Card>
      </div>
    );
  }

  if (view.kind === 'quiz') {
    const qs = QUIZZES[view.id];
    const done = qs.every((q) => answers[q.id] !== undefined);
    return (
      <div className="academypage">
        <Card id={`quiz-${view.id}`} title={`Quiz: ${lessonOf(view.id).title}`}>
          <p className="hint">You need {MASTERY_PERCENT}% to master this lesson. You can retake it as often as you like.</p>
          <form onSubmit={(e) => { e.preventDefault(); if (!done) return; const fb = gradeQuiz(view.id, answers); update((s) => applyQuiz(s, view.id, fb)); announce(fb.mastered ? 'Lesson mastered' : 'Quiz scored'); setView({ kind: 'quiz-result', id: view.id, fb }); window.scrollTo?.(0, 0); }}>
            <Questions qs={qs} answers={answers} setAnswers={setAnswers} name="q" />
            <p className="row">
              <button type="submit" className="btn primary" disabled={!done}>Check my answers</button>
              <button type="button" className="btn" onClick={() => go({ kind: 'lesson', id: view.id })}>Back to the lesson</button>
            </p>
          </form>
        </Card>
      </div>
    );
  }

  if (view.kind === 'quiz-result') {
    const { fb } = view;
    return (
      <div className="academypage">
        <Card id="quiz-result" title={fb.mastered ? 'Lesson mastered' : 'Not there yet'}>
          <p className="big" role="status">{fb.correct}<span> of {fb.total} right ({fb.percent}%)</span></p>
          <p>{fb.mastered ? 'Nice work. This lesson is marked mastered.' : `You need ${MASTERY_PERCENT}% to master it. Read the notes below, review the lesson and try again.`}</p>
          <ol className="feedback">
            {fb.items.map((it) => (
              <li key={it.question.id} className={it.right ? 'fb right' : 'fb wrong'}>
                <p><strong>{it.right ? '✓ Correct' : '✗ Not quite'}.</strong> {it.question.text}</p>
                {!it.right && <p>You chose: {it.chosen === null ? 'no answer' : it.question.choices[it.chosen]}. Right answer: {it.question.choices[it.question.answer]}.</p>}
                <p className="hint">{it.question.why}</p>
              </li>
            ))}
          </ol>
          <p className="row">
            {!fb.mastered && <button type="button" className="btn primary" onClick={() => go({ kind: 'quiz', id: view.id })}>Try the quiz again</button>}
            {!fb.mastered && <button type="button" className="btn" onClick={() => go({ kind: 'lesson', id: view.id })}>Review the lesson</button>}
            <button type="button" className={fb.mastered ? 'btn primary' : 'btn'} onClick={() => go({ kind: 'home' })}>Back to my course</button>
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="academypage">
      <div className="grid">
        <Card id="academy-intro" title="HER Academy (sample)">
          <p>This is a sample course to test how HER Academy would work: a placement check, skipping what you already know, and quizzes with feedback. It is not the real curriculum.</p>
          <div className="progress-row"><progress max={prog.total} value={prog.resolved} aria-label="Course progress" /><span>{prog.resolved} of {prog.total} lessons done or skipped</span></div>
          {next ? <p>Next up: <strong>{next.title}</strong></p> : <p><strong>Course complete.</strong></p>}
        </Card>
        <Card id="academy-placement" title="Placement check">
          {state.academy.placement ? <p>Taken. Lessons you already know were skipped.</p> : <p>Not taken yet. It takes about three minutes and can skip lessons you already know.</p>}
          <p className="row">
            <button type="button" className="btn primary" onClick={() => go({ kind: 'placement' })}>{state.academy.placement ? 'Retake the check' : 'Take the placement check'}</button>
            {!state.academy.placement && Object.keys(state.academy.lessons).length === 0 && <button type="button" className="btn" onClick={() => { update((s) => startWithoutPlacement(s)); announce('Starting from the beginning'); }}>Start from the beginning</button>}
          </p>
        </Card>
        {LESSONS.map((l) => {
          const p = state.academy.lessons[l.id];
          const status = !p ? 'Not started' : p.status === 'skipped' ? 'Skipped: you already know this' : p.status === 'mastered' ? `Mastered (best ${p.bestPercent}%)` : p.bestPercent !== null ? `Needs practice (best ${p.bestPercent}%)` : 'In progress';
          return (
            <Card key={l.id} id={`l-${l.id}`} title={l.title}>
              <p>{l.summary}</p>
              <p><span className={p?.status === 'mastered' || p?.status === 'skipped' ? 'tag' : 'hint'}>{p?.status === 'mastered' || p?.status === 'skipped' ? '✓ ' : ''}{status}</span></p>
              <p className="row">
                <button type="button" className="btn primary" aria-label={`Open lesson: ${l.title}`} onClick={() => go({ kind: 'lesson', id: l.id })}>{p?.status === 'skipped' || p?.status === 'mastered' ? 'Review lesson' : 'Open lesson'}</button>
                <button type="button" className="btn" aria-label={`Take quiz: ${l.title}`} onClick={() => go({ kind: 'quiz', id: l.id })}>Take quiz</button>
              </p>
            </Card>
          );
        })}
      </div>
      {confirmReset ? (
        <p className="row"><span className="grow">Start the sample course over? Your results here are cleared. Nothing else changes.</span>
          <button type="button" className="btn primary" onClick={() => { update((s) => resetAcademy(s)); setConfirmReset(false); announce('Course reset'); }}>Yes, start over</button>
          <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Cancel</button></p>
      ) : <button type="button" className="btn" onClick={() => setConfirmReset(true)}>Start the sample course over</button>}
    </div>
  );
}
