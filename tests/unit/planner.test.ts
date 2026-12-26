import { addMonths, describeDay, daySummary, firstOfMonth, monthMatrix, weekOf, weekdayNames } from '../../src/domain/calendar';
import { scheduleWindow, addBlock, addChecklistItem, applyRoutine, habitDone, removeBlock, routineApplied, saveRoutine, setBlockDuration, setMeal, setPageNote, toggleBlock, toggleChecklistItem, toggleGratitude, toggleHabit, toggleSelfCare, toggleTomorrow, setWord, dayPageOf } from '../../src/domain/planner';
import { addStroke, clearInk, eraseAt, INK_PAGE_MAX_POINTS, simplify, totalPoints, undoStroke } from '../../src/domain/ink';
import { applyPlacement, applyQuiz, courseProgress, gradeQuiz, LESSONS, nextLesson, PLACEMENT, QUIZZES, resetAcademy, scorePlacement, startWithoutPlacement } from '../../src/domain/academy';
import { deleteJournalEntry, journalByDate, saveJournalEntry, JOURNAL_MAX_CHARS } from '../../src/domain/journal';
import { normalizeState } from '../../src/domain/state';
import { setDecorations, setWakeBed, toggleDaySection } from '../../src/domain/settings';
import { exportBackup, parseBackup } from '../../src/data/backup';
import { seedState } from '../../src/domain/fixtures';
import type { AppState } from '../../src/domain/types';

const TZ = 'America/New_York';
const D = '2027-01-11';
const base = (): AppState => seedState(D, TZ);

describe('calendar', () => {
  it('builds whole-week month grids for either week start', () => {
    const mon = monthMatrix(D, 1);
    expect(mon.every((r) => r.length === 7)).toBe(true);
    expect(mon[0][0].day).toBe('2026-12-28');
    expect(mon[0][3].inMonth).toBe(false);
    expect(mon.flat().filter((c) => c.inMonth)).toHaveLength(31);
    const sun = monthMatrix(D, 0);
    expect(sun[0][0].day).toBe('2026-12-27');
  });
  it('week starts on the chosen day and month math rolls over years', () => {
    expect(weekOf(D, 1)[0]).toBe(D);
    expect(weekOf(D, 0)[0]).toBe('2027-01-10');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-01');
    expect(addMonths('2027-01-11', -1)).toBe('2026-12-01');
    expect(firstOfMonth(D)).toBe('2027-01-01');
    expect(weekdayNames(1)[0]).toBe('Mon');
    expect(weekdayNames(0, 'long')[0]).toBe('Sunday');
  });
  it('summarizes a day without color-only meaning', () => {
    const s = daySummary(base(), D);
    expect(s.events.length).toBeGreaterThan(0);
    expect(describeDay(s, 'Monday')).toContain('Monday');
  });
});

describe('schedule blocks', () => {
  it('adds, resizes, completes the linked task and removes', () => {
    let s = base();
    const task = s.tasks.find((t) => t.status === 'open')!;
    s = addBlock(s, { id: 'b-new', day: D, startMin: 600, durMin: 50, title: ' Study ', taskId: task.id });
    const b = s.blocks.find((x) => x.id === 'b-new')!;
    expect(b.title).toBe('Study');
    expect(b.durMin % 5).toBe(0);
    expect(addBlock(s, { id: 'b-new', day: D, startMin: 600, durMin: 50, title: 'Dup' }).blocks).toHaveLength(s.blocks.length);
    expect(addBlock(s, { id: 'x', day: D, startMin: 0, durMin: 30, title: '   ' })).toBe(s);
    s = setBlockDuration(s, 'b-new', 5);
    expect(s.blocks.find((x) => x.id === 'b-new')!.durMin).toBe(15);
    s = toggleBlock(s, 'b-new', D);
    expect(s.tasks.find((t) => t.id === task.id)!.status).toBe('done');
    s = toggleBlock(s, 'b-new', D);
    expect(s.tasks.find((t) => t.id === task.id)!.status).toBe('open');
    expect(removeBlock(s, 'b-new').blocks.some((x) => x.id === 'b-new')).toBe(false);
  });
});

describe('checklist and routines', () => {
  it('applying a routine twice never doubles the steps', () => {
    let s = base();
    const r = s.routines[0];
    const first = applyRoutine(s, r.id, '2027-01-12');
    expect(routineApplied(first, r.id, '2027-01-12')).toBe(true);
    expect(applyRoutine(first, r.id, '2027-01-12')).toBe(first);
    s = saveRoutine(first, { ...r, steps: [] });
    expect(s).toBe(first);
  });
  it('adds, toggles checklist items', () => {
    let s = addChecklistItem(base(), { id: 'c1', day: D, title: 'Pack bag' });
    s = toggleChecklistItem(s, 'c1');
    expect(s.checklist.find((c) => c.id === 'c1')!.done).toBe(true);
  });
});

describe('day page extras', () => {
  it('toggles self-care, gratitude cap and tomorrow cap, habits, meals, word', () => {
    let s = base();
    s = toggleSelfCare(s, D, 'hydrate');
    expect(dayPageOf(s, D).selfCare).toContain('hydrate');
    s = toggleSelfCare(s, D, 'hydrate');
    expect(dayPageOf(s, D).selfCare).not.toContain('hydrate');
    for (const g of ['a', 'b', 'c', 'd']) s = toggleGratitude(s, D, g);
    expect(dayPageOf(s, D).gratitude.length).toBeLessThanOrEqual(3);
    for (const g of ['a', 'b', 'c', 'd']) s = toggleTomorrow(s, D, g);
    expect(dayPageOf(s, D).tomorrow.length).toBeLessThanOrEqual(3);
    s = setMeal(s, D, 'lunch', 'Salad');
    expect(dayPageOf(s, D).meals.lunch).toBe('Salad');
    s = setWord(s, D, 'Calm');
    s = setWord(s, D, 'Calm');
    expect(dayPageOf(s, D).word).toBe('');
    const h = s.habits[0].id;
    s = toggleHabit(s, D, h);
    expect(habitDone(s, D, h)).toBe(!habitDone(base(), D, h));
  });
  it('keeps page notes and caps their length', () => {
    const s = setPageNote(base(), 'd:2027-01-11', 'x'.repeat(20000));
    expect(s.pageNotes['d:2027-01-11'].length).toBeLessThanOrEqual(5000);
  });
});

describe('ink', () => {
  const stroke = { c: 'ink' as const, w: 2 as const, p: [0, 0, 10, 10, 30, 30, 60, 60] };
  it('adds, undoes, erases and clears strokes', () => {
    let s = addStroke(base(), 'p', stroke).state;
    expect(s.ink.p.strokes).toHaveLength(1);
    s = addStroke(s, 'p', { ...stroke, p: [300, 300, 320, 320, 340, 340] }).state;
    s = eraseAt(s, 'p', 320, 320, 20);
    expect(s.ink.p?.strokes.length ?? 0).toBeLessThan(2);
    s = undoStroke(s, 'p');
    s = clearInk(s, 'p');
    expect(s.ink.p).toBeUndefined();
  });
  it('refuses a page that is full instead of dropping ink silently', () => {
    let s = base();
    const big = Array.from({ length: INK_PAGE_MAX_POINTS * 2 + 4 }, (_, i) => i * 3);
    const r = addStroke(s, 'p', { c: 'ink', w: 1, p: big });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('page-full');
    expect(totalPoints(r.state)).toBe(0);
    expect(simplify([0, 0, 0, 0, 0, 0]).length).toBeLessThanOrEqual(4);
  });
});

describe('HER Academy sample course', () => {
  const allRight = Object.fromEntries(PLACEMENT.map((q) => [q.id, q.answer]));
  const allWrong = Object.fromEntries(PLACEMENT.map((q) => [q.id, (q.answer + 1) % q.choices.length]));
  it('placement skips what you know and keeps what you do not', () => {
    expect(scorePlacement(allRight).perLesson.every((r) => r.skip)).toBe(true);
    let s = applyPlacement(base(), allRight, 1);
    expect(courseProgress(s)).toEqual({ resolved: LESSONS.length, total: LESSONS.length });
    expect(nextLesson(s)).toBeNull();
    s = applyPlacement(resetAcademy(s), allWrong, 2);
    expect(courseProgress(s).resolved).toBe(0);
    expect(nextLesson(s)?.id).toBe(LESSONS[0].id);
  });
  it('quiz gives per-question feedback and mastery sticks', () => {
    const l = LESSONS[0].id;
    const right = Object.fromEntries(QUIZZES[l].map((q) => [q.id, q.answer]));
    const fb = gradeQuiz(l, right);
    expect(fb.mastered).toBe(true);
    expect(fb.items.every((i) => i.right)).toBe(true);
    let s = applyQuiz(base(), l, fb);
    const bad = gradeQuiz(l, {});
    expect(bad.mastered).toBe(false);
    expect(bad.items.every((i) => i.question.why.length > 0)).toBe(true);
    s = applyQuiz(s, l, bad);
    expect(s.academy.lessons[l].status).toBe('mastered');
    expect(s.academy.lessons[l].bestPercent).toBe(100);
    expect(s.academy.lessons[l].attempts).toBe(2);
  });
  it('a mastered lesson stays mastered after a later placement', () => {
    const l = LESSONS[0].id;
    let s = applyQuiz(base(), l, gradeQuiz(l, Object.fromEntries(QUIZZES[l].map((q) => [q.id, q.answer]))));
    s = applyPlacement(s, allWrong, 1);
    expect(s.academy.lessons[l].status).toBe('mastered');
    expect(startWithoutPlacement(resetAcademy(s)).academy.lessons[l].status).toBe('learning');
  });
});

describe('journal entries', () => {
  it('saves, edits, orders and deletes, capping length', () => {
    let s = saveJournalEntry(base(), { id: 'j9', day: D, promptId: null, text: 'x'.repeat(JOURNAL_MAX_CHARS + 50) }, 5);
    expect(s.journal.find((j) => j.id === 'j9')!.text.length).toBe(JOURNAL_MAX_CHARS);
    s = saveJournalEntry(s, { id: 'j9', day: D, promptId: null, text: 'short' }, 6);
    expect(s.journal.filter((j) => j.id === 'j9')).toHaveLength(1);
    expect(journalByDate(s)[0].day >= journalByDate(s)[1].day).toBe(true);
    expect(deleteJournalEntry(s, 'j9').journal.some((j) => j.id === 'j9')).toBe(false);
  });
});

describe('older saved data and backups', () => {
  it('fills missing planner fields so an old backup still opens', () => {
    const old: any = { ...base() };
    for (const k of ['blocks', 'routines', 'checklist', 'journal', 'academy', 'dayPages', 'habits', 'habitLog', 'pageNotes', 'ink']) delete old[k];
    delete old.settings.appearance;
    const n = normalizeState(old);
    expect(n.blocks).toEqual([]);
    expect(n.ink).toEqual({});
    expect(n.settings.appearance).toBe('white');
    expect(n.settings.weekStartsOn).toBe(1);
  });
  it('restores planner pages and handwriting from a backup exactly', () => {
    let s = addStroke(base(), 'd:2027-01-11', { c: 'accent', w: 3, p: [5, 5, 50, 50, 90, 90] }).state;
    s = setPageNote(s, 'd:2027-01-11', 'typed note');
    const r = parseBackup(exportBackup(s, 9));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state).toEqual(s);
  });
  it('rejects a backup with damaged handwriting', () => {
    const s = addStroke(base(), 'k', { c: 'ink', w: 1, p: [1, 1, 40, 40] }).state;
    const b = JSON.parse(exportBackup(s, 1));
    b.data.ink.k.strokes[0].p = ['a'];
    expect(parseBackup(JSON.stringify(b)).ok).toBe(false);
  });
});

describe('personalized day page settings', () => {
  it('schedule window runs wake to bed, and wraps past midnight for an overnight day', () => {
    expect(scheduleWindow(360, 1320)).toEqual({ startH: 6, endH: 22 });
    expect(scheduleWindow(960, 480)).toEqual({ startH: 16, endH: 32 });
    expect(scheduleWindow(540, 1350)).toEqual({ startH: 9, endH: 22 });
  });

  it('wake and bed are validated, and sections can be switched off and back on', () => {
    const s = base();
    expect(s.settings.wakeMinutes).toBe(360);
    expect(s.settings.daySections).toContain('household');
    expect(setWakeBed(s, 960, 480, 0).settings.wakeMinutes).toBe(960);
    expect(setWakeBed(s, 960, 960, 0)).toBe(s);
    expect(setWakeBed(s, -5, 480, 0)).toBe(s);
    const off = toggleDaySection(s, 'finance');
    expect(off.settings.daySections).not.toContain('finance');
    expect(toggleDaySection(off, 'finance').settings.daySections).toContain('finance');
  });

  it('older saved data and bad values get safe defaults', () => {
    const old = base();
    const loose = { ...old, settings: { ...old.settings, wakeMinutes: undefined, bedMinutes: 99999, daySections: undefined } } as unknown as AppState;
    const n = normalizeState(loose);
    expect(n.settings.wakeMinutes).toBe(360);
    expect(n.settings.bedMinutes).toBe(1320);
    expect(n.settings.daySections.length).toBeGreaterThan(5);
  });

  it('household items are kept apart from the main checklist', () => {
    const s = addChecklistItem(base(), { id: 'h1', day: D, title: 'Dishes', area: 'household' });
    expect(s.checklist.find((c) => c.id === 'h1')?.area).toBe('household');
    const round = parseBackup(exportBackup(s, Date.parse("2027-01-11T12:00:00Z")));
    expect(round.ok && round.state.checklist.find((c) => c.id === 'h1')?.area).toBe('household');
  });
});

describe('decorations setting', () => {
  it('defaults to butterflies, accepts only known values, and old data gets the default', () => {
    const s = base();
    expect(s.settings.decorations).toBe('butterflies');
    expect(setDecorations(s, 'none').settings.decorations).toBe('none');
    expect(setDecorations(s, 'glitter' as never)).toBe(s);
    const loose = { ...s, settings: { ...s.settings, decorations: undefined } } as unknown as AppState;
    expect(normalizeState(loose).settings.decorations).toBe('butterflies');
  });
});
