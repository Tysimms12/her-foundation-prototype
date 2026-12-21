import type { AcademyState, AppState, LessonProgress } from './types';

/**
 * SAMPLE COURSE. Written to test how HER Academy would work (placement check, skipping what you
 * already know, quizzes with feedback). It is not the real HER Academy curriculum.
 */
export interface Question {
  id: string;
  lessonId: string;
  text: string;
  choices: string[];
  answer: number;
  why: string;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  summary: string;
  cards: { heading: string; body: string }[];
}

export const MASTERY_PERCENT = 75;
export const SKIP_PERCENT = 80;

export const LESSONS: Lesson[] = [
  {
    id: 'l1',
    title: 'Choose your top three',
    minutes: 4,
    summary: 'Pick the few things that make a day a success.',
    cards: [
      { heading: 'Three, not nine', body: 'Your top three are the things that make today a good day even if nothing else gets done. Everything else can wait on the master list.' },
      { heading: 'Urgent and important', body: 'Look first at what is due soon, then at what moves a goal forward or protects your health. A task that is neither can usually wait.' },
      { heading: 'When a task keeps moving', body: 'If you move the same task three times, stop and decide: keep it, make it smaller, or archive it. Archiving is a decision, not a failure.' },
      { heading: 'On a low-energy day', body: 'Choose a smaller top three: urgent obligations and basic care. Nothing is lost, and the rest is still on your list.' },
    ],
  },
  {
    id: 'l2',
    title: 'Bills first: due dates before amounts',
    minutes: 4,
    summary: 'Know what to look at first, and what “no amount yet” means.',
    cards: [
      { heading: 'Due date decides when', body: 'A bill’s due date tells you when to look at it. Its amount tells you how much you need. Start with anything overdue, then what is due soonest.' },
      { heading: 'Not entered is not zero', body: 'If you have not entered an amount yet, the planner shows “not entered”. It is never treated as $0.' },
      { heading: 'Critical first', body: 'In this planner’s sample rule, critical bills such as rent come before low-priority ones such as subscriptions when money is short.' },
      { heading: 'Paid is a note, not a payment', body: 'Marking a bill paid only updates your planner. This prototype never moves money or contacts a bank.' },
    ],
  },
];

export const PLACEMENT: Question[] = [
  { id: 'p1', lessonId: 'l1', text: 'A day has nine tasks. How many belong in the top three?', choices: ['All nine, in order', 'Three that matter most today', 'Whatever is easiest', 'The three longest'], answer: 1, why: 'The top three is a short list of what makes the day a success. The rest waits.' },
  { id: 'p2', lessonId: 'l1', text: 'A task has been moved to tomorrow three times. What is a good next step?', choices: ['Keep moving it', 'Mark it done', 'Decide: keep it, shrink it, or archive it', 'Delete it without looking'], answer: 2, why: 'Three moves is a signal to decide, not to keep postponing.' },
  { id: 'p3', lessonId: 'l1', text: 'Which fits best on a Recovery day?', choices: ['A big project outline', 'Reorganizing the closet', 'Starting a new hobby', 'An urgent obligation or basic care'], answer: 3, why: 'Recovery days focus on urgent obligations and basic care.' },
  { id: 'p4', lessonId: 'l2', text: 'Which bill do you look at first?', choices: ['Due in 20 days, $12', 'Overdue by 2 days', 'Due in 9 days, $400', 'Paid last week'], answer: 1, why: 'Overdue comes first, then what is due soonest.' },
  { id: 'p5', lessonId: 'l2', text: 'A bill shows no amount yet. In the planner this means…', choices: ['Zero dollars', 'The bill is paid', 'The amount is not entered yet', 'The bill is free'], answer: 2, why: 'A missing amount is “not entered yet”, never zero.' },
  { id: 'p6', lessonId: 'l2', text: 'When money is short, which sample rule applies?', choices: ['Pay the cheapest first', 'Critical bills first, then the rest by due date', 'Pay in alphabetical order', 'Skip every bill'], answer: 1, why: 'Critical bills such as rent come before low-priority ones.' },
];

export const QUIZZES: Record<string, Question[]> = {
  l1: [
    { id: 'q1', lessonId: 'l1', text: 'What is the top three for?', choices: ['A full to-do list', 'The few things that make the day a success', 'A list of ideas', 'A weekly plan'], answer: 1, why: 'It is the few things that make today a success.' },
    { id: 'q2', lessonId: 'l1', text: 'Which belongs on the master list instead of today’s top three?', choices: ['Something due today', 'An urgent appointment', 'A someday idea with no date', 'A task due in an hour'], answer: 2, why: 'Ideas with no date can wait on the master list.' },
    { id: 'q3', lessonId: 'l1', text: 'After a task has moved three times, the planner asks you to…', choices: ['Decide what to do with it', 'Delete it forever', 'Ignore it', 'Reset the week'], answer: 0, why: 'You decide: keep it, shrink it, or archive it.' },
    { id: 'q4', lessonId: 'l1', text: 'On a low-energy day your top three should be…', choices: ['Bigger than usual', 'Empty', 'Smaller, with urgent items and basic care', 'The same as always'], answer: 2, why: 'A smaller list protects your energy and keeps the urgent things safe.' },
  ],
  l2: [
    { id: 'q5', lessonId: 'l2', text: 'What decides when to look at a bill?', choices: ['Its payee name', 'Its due date', 'Its color', 'Its amount'], answer: 1, why: 'The due date decides when. The amount decides how much.' },
    { id: 'q6', lessonId: 'l2', text: 'A bill with no amount entered should show as…', choices: ['Hidden', '$0.00', 'Paid', 'Not entered yet'], answer: 3, why: 'Not entered is never treated as zero.' },
    { id: 'q7', lessonId: 'l2', text: 'Which do you check first?', choices: ['Overdue bills', 'Bills due next month', 'Paid bills', 'Subscriptions'], answer: 0, why: 'Overdue bills come first.' },
    { id: 'q8', lessonId: 'l2', text: 'In this prototype, marking a bill paid…', choices: ['Sends real money', 'Updates only your planner; it does not move money', 'Calls the bank', 'Deletes the bill'], answer: 1, why: 'It is a note in your planner. The prototype never moves money.' },
  ],
};

export const percentOf = (correct: number, total: number): number => (total === 0 ? 0 : Math.round((correct / total) * 100));

export interface PlacementResult {
  perLesson: { lessonId: string; correct: number; total: number; percent: number; skip: boolean }[];
}

export function scorePlacement(answers: Record<string, number>): PlacementResult {
  return {
    perLesson: LESSONS.map((l) => {
      const qs = PLACEMENT.filter((q) => q.lessonId === l.id);
      const correct = qs.filter((q) => answers[q.id] === q.answer).length;
      const percent = percentOf(correct, qs.length);
      return { lessonId: l.id, correct, total: qs.length, percent, skip: percent >= SKIP_PERCENT };
    }),
  };
}

/** Record a placement check. A lesson already mastered by quiz stays mastered. Everything else follows the score. */
export function applyPlacement(state: AppState, answers: Record<string, number>, nowTs: number): AppState {
  const result = scorePlacement(answers);
  const lessons: Record<string, LessonProgress> = { ...state.academy.lessons };
  for (const r of result.perLesson) {
    const cur = lessons[r.lessonId];
    if (cur?.status === 'mastered') continue;
    lessons[r.lessonId] = { status: r.skip ? 'skipped' : 'learning', bestPercent: r.percent, attempts: cur?.attempts ?? 0 };
  }
  return { ...state, academy: { placement: { answers, takenTs: nowTs }, lessons } };
}

/** For someone who prefers to start from the beginning without the check. */
export function startWithoutPlacement(state: AppState): AppState {
  const lessons: Record<string, LessonProgress> = { ...state.academy.lessons };
  for (const l of LESSONS) if (!lessons[l.id]) lessons[l.id] = { status: 'learning', bestPercent: null, attempts: 0 };
  return { ...state, academy: { ...state.academy, lessons } };
}

export interface QuizFeedback {
  correct: number;
  total: number;
  percent: number;
  mastered: boolean;
  items: { question: Question; chosen: number | null; right: boolean }[];
}

export function gradeQuiz(lessonId: string, answers: Record<string, number>): QuizFeedback {
  const qs = QUIZZES[lessonId] ?? [];
  const items = qs.map((q) => ({ question: q, chosen: answers[q.id] ?? null, right: answers[q.id] === q.answer }));
  const correct = items.filter((i) => i.right).length;
  const percent = percentOf(correct, qs.length);
  return { correct, total: qs.length, percent, mastered: qs.length > 0 && percent >= MASTERY_PERCENT, items };
}

export function applyQuiz(state: AppState, lessonId: string, fb: QuizFeedback): AppState {
  const cur = state.academy.lessons[lessonId];
  const best = Math.max(cur?.bestPercent ?? 0, fb.percent);
  const status: LessonProgress['status'] = cur?.status === 'mastered' || fb.mastered ? 'mastered' : 'learning';
  return { ...state, academy: { ...state.academy, lessons: { ...state.academy.lessons, [lessonId]: { status, bestPercent: best, attempts: (cur?.attempts ?? 0) + 1 } } } };
}

export const resetAcademy = (state: AppState): AppState => ({ ...state, academy: { placement: null, lessons: {} } satisfies AcademyState });

export function nextLesson(state: AppState): Lesson | null {
  return LESSONS.find((l) => {
    const st = state.academy.lessons[l.id]?.status;
    return st !== 'mastered' && st !== 'skipped';
  }) ?? null;
}

export function courseProgress(state: AppState): { resolved: number; total: number } {
  const resolved = LESSONS.filter((l) => ['mastered', 'skipped'].includes(state.academy.lessons[l.id]?.status ?? '')).length;
  return { resolved, total: LESSONS.length };
}
