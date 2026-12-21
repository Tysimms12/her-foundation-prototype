import { addDays, timestampOf, type DayKey } from './time';
import { emptyState } from './state';
import { ensureInstances } from './commitments';
import { newTask } from './tasks';
import { applyRoutine } from './planner';
import type { AppState, Commitment } from './types';

/**
 * Entirely fictional demonstration data. Names, payees, amounts and appointments are invented.
 * Nothing here comes from a real person, account or household.
 */
export function seedState(today: DayKey, timeZone: string): AppState {
  const base = emptyState(timeZone);
  const t = (day: DayKey, mins: number) => timestampOf(day, mins, timeZone);
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);

  const templates: Commitment[] = [
    { id: 'c-bills', title: 'Check the bill list', category: 'finance', tiers: ['executive', 'essential', 'recovery'], weekdays: null, optedOut: false },
    { id: 'c-urgent-pay', title: 'Handle anything urgent or overdue', category: 'finance', tiers: ['executive', 'essential', 'recovery'], weekdays: null, optedOut: false },
    { id: 'c-wake', title: 'Wake-up routine', category: 'consistency', tiers: ['executive', 'essential'], weekdays: null, optedOut: false },
    { id: 'c-winddown', title: 'Wind-down routine', category: 'consistency', tiers: ['executive', 'essential', 'recovery'], weekdays: null, optedOut: false },
    { id: 'c-top3', title: 'Set your top three', category: 'responsibilities', tiers: ['executive', 'essential'], weekdays: null, optedOut: false },
    { id: 'c-reset', title: '15-minute home reset', category: 'responsibilities', tiers: ['executive'], weekdays: null, optedOut: false },
    { id: 'c-project', title: 'One next action on your main project', category: 'projects', tiers: ['executive'], weekdays: [1, 2, 3, 4, 5], optedOut: false },
    { id: 'c-water', title: 'Water goal', category: 'selfcare', tiers: ['executive', 'essential', 'recovery'], weekdays: null, optedOut: false },
    { id: 'c-meal', title: 'Eat something nourishing', category: 'selfcare', tiers: ['executive', 'essential', 'recovery'], weekdays: null, optedOut: false },
    { id: 'c-study', title: '15-minute study block', category: 'education', tiers: ['executive'], weekdays: [1, 3, 5], optedOut: false },
  ];

  let s: AppState = {
    ...base,
    templates,
    tasks: [
      newTask({ id: 't1', title: 'Send the sample timesheet', essential: true, recoveryOk: true, scheduledDay: today, createdDay: yesterday, category: 'responsibilities' }),
      newTask({ id: 't2', title: 'Call the sample clinic to move an appointment', essential: true, recoveryOk: true, scheduledDay: today, createdDay: yesterday, category: 'responsibilities', sizeMin: 15 }),
      newTask({ id: 't3', title: 'Plan the week of meals', essential: false, scheduledDay: today, createdDay: yesterday, category: 'selfcare', sizeMin: 45 }),
      newTask({ id: 't4', title: 'Draft chapter outline (sample project)', essential: false, scheduledDay: tomorrow, createdDay: yesterday, category: 'projects', sizeMin: 120 }),
      newTask({ id: 't5', title: 'Renew sample library card', scheduledDay: null, createdDay: yesterday }),
      newTask({ id: 't6', title: 'Declutter one shelf', scheduledDay: null, createdDay: yesterday, category: 'responsibilities', sizeMin: 15 }),
    ],
    topThree: { [today]: ['t1', 't2', 't3'] },
    events: [
      { id: 'e1', title: 'Sample Night Shift', startTs: t(today, 19 * 60), endTs: t(tomorrow, 7 * 60), kind: 'work', urgent: false },
      { id: 'e2', title: 'Sample dentist check-up', startTs: t(today, 14 * 60 + 30), endTs: t(today, 15 * 60 + 15), kind: 'appointment', urgent: false },
      { id: 'e3', title: 'Sample timesheet due', startTs: t(today, 17 * 60), endTs: t(today, 17 * 60), kind: 'deadline', urgent: true },
      { id: 'e4', title: 'Sample study session', startTs: t(today, 16 * 60), endTs: t(today, 16 * 60 + 15), kind: 'commitment', urgent: false },
    ],
    bills: [
      { id: 'b1', payee: 'Sample Power Co.', amountCents: 8450, dueDay: addDays(today, -2), status: 'unpaid', priority: 'auto', paidDay: null },
      { id: 'b2', payee: 'Sample Phone Plan', amountCents: null, dueDay: addDays(today, 2), status: 'unpaid', priority: 'auto', paidDay: null },
      { id: 'b3', payee: 'Sample Rent', amountCents: 120000, dueDay: addDays(today, 6), status: 'unpaid', priority: 'critical', paidDay: null },
      { id: 'b4', payee: 'Sample Streaming', amountCents: 1299, dueDay: addDays(today, 11), status: 'unpaid', priority: 'low', paidDay: null },
    ],
    finance: { availableCents: 95000, paydayDay: addDays(today, 7), paydayExpectedCents: 210000 },
    wellness: { [today]: { sleepHours: null, waterGlasses: 2, meals: 1, supplementsDone: false } },
    notes: [{ id: 'n1', text: 'Ask the sample landlord about the leaky tap', createdDay: yesterday, taskId: null }],
    settings: { ...base.settings, lastRolloverDay: today },
    dayModes: { [today]: 'executive' },
    routines: [
      { id: 'r-morning', title: 'Morning reset', steps: [{ id: 's1', title: 'Drink a glass of water' }, { id: 's2', title: 'Open the curtains' }, { id: 's3', title: 'Read today’s page' }, { id: 's4', title: 'Stretch for five minutes' }] },
      { id: 'r-evening', title: 'Evening wind-down', steps: [{ id: 's1', title: 'Tidy one surface' }, { id: 's2', title: 'Choose tomorrow’s top three' }, { id: 's3', title: 'Lay out tomorrow’s things' }, { id: 's4', title: 'Lights out on time' }] },
      { id: 'r-shift', title: 'Shift prep', steps: [{ id: 's1', title: 'Pack bag' }, { id: 's2', title: 'Charge phone' }, { id: 's3', title: 'Prep a meal' }] },
    ],
    habits: [
      { id: 'h1', title: 'Water goal' },
      { id: 'h2', title: 'Move my body' },
      { id: 'h3', title: 'Read' },
      { id: 'h4', title: 'Early night' },
    ],
    habitLog: { [yesterday]: ['h1', 'h3'], [addDays(today, -2)]: ['h1', 'h2', 'h4'], [addDays(today, -3)]: ['h1', 'h2'] },
    blocks: [
      { id: 'k1', day: today, startMin: 9 * 60, durMin: 60, title: 'Focus block', taskId: 't1', routineId: null, done: false },
      { id: 'k2', day: today, startMin: 12 * 60 + 30, durMin: 30, title: 'Meal', taskId: null, routineId: null, done: false },
      { id: 'k3', day: tomorrow, startMin: 10 * 60, durMin: 120, title: 'Draft chapter outline', taskId: 't4', routineId: null, done: false },
    ],
    journal: [
      { id: 'j1', day: yesterday, promptId: 'p-gratitude', text: 'Sample entry: a quiet morning, finished the first draft, and took a short walk.', createdTs: t(yesterday, 21 * 60), updatedTs: t(yesterday, 21 * 60) },
      { id: 'j2', day: addDays(today, -3), promptId: null, text: 'Sample entry: busy day. Learning to put the three important things first.', createdTs: t(addDays(today, -3), 20 * 60), updatedTs: t(addDays(today, -3), 20 * 60) },
    ],
    dayPages: { [yesterday]: { selfCare: ['hydrate', 'mindful'], meals: { breakfast: 'Oatmeal and fruit', lunch: '', dinner: 'Rice and veggies', snacks: '' }, gratitude: ['A quiet moment'], win: 'Finished the sample draft', tomorrow: [], word: 'Steady' } },
  };
  s = applyRoutine(s, 'r-morning', today);
  s = ensureInstances(s, today);
  return s;
}
