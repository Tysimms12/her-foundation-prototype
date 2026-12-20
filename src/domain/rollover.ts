import { addDays, compareDay, daysAfterThrough, type DayKey } from './time';
import { audit } from './state';
import { closeDay, ensureInstances } from './commitments';
import { PANEL_PLANS } from './modes';
import type { AppState } from './types';

/**
 * Start-of-day processing, run whenever the app opens. Safe to run any number of times:
 *
 *  - Finished days are closed (activity => "missed", no activity => "no data").
 *  - Open, scheduled tasks from earlier days: essential ones move to today in place (one task,
 *    one postponement, however many days were skipped); optional ones go back to the master list.
 *  - Unfinished essential top-three tasks carry into today's top three while there is room.
 *  - Today's commitment instances are created once, never back-filled.
 */
export function openDay(state: AppState, today: DayKey, nowTs: number): AppState {
  const last = state.settings.lastRolloverDay;
  if (last === today) return ensureInstances(state, today);
  // Clock or boundary moved backwards: do not roll tasks forward from the future.
  if (last && compareDay(last, today) > 0) return ensureInstances(state, today);

  let s = state;
  let rolled = 0;
  let released = 0;

  if (last) {
    for (const d of [last, ...daysAfterThrough(last, addDays(today, -1))]) {
      if (compareDay(d, today) < 0) s = closeDay(s, d);
    }
    const threshold = s.settings.postponeThreshold;
    s = {
      ...s,
      tasks: s.tasks.map((t) => {
        if (t.status !== 'open' || t.scheduledDay === null || compareDay(t.scheduledDay, today) >= 0) return t;
        if (t.essential) {
          rolled += 1;
          const postponeCount = t.postponeCount + 1;
          return { ...t, scheduledDay: today, postponeCount, needsReview: postponeCount >= threshold };
        }
        released += 1;
        return { ...t, scheduledDay: null };
      }),
    };
    // Carry unfinished essential top-three tasks into today.
    const plan = PANEL_PLANS[s.dayModes[today] ?? s.settings.mode];
    const carried = (s.topThree[last] ?? []).filter((id) => {
      const t = s.tasks.find((x) => x.id === id);
      return t && t.status === 'open' && t.essential && plan.topThreeEligible(t);
    });
    const current = s.topThree[today] ?? [];
    const merged = [...current];
    for (const id of carried) if (!merged.includes(id) && merged.length < plan.topThreeMax) merged.push(id);
    if (merged.length !== current.length) s = { ...s, topThree: { ...s.topThree, [today]: merged } };
  }

  s = { ...s, dayModes: { ...s.dayModes, [today]: s.dayModes[today] ?? s.settings.mode } };
  s = ensureInstances(s, today);
  s = { ...s, settings: { ...s.settings, lastRolloverDay: today } };
  return audit(s, nowTs, 'open-day', `Opened ${today}. ${rolled} essential task(s) rolled forward, ${released} optional task(s) returned to the master list.`);
}
