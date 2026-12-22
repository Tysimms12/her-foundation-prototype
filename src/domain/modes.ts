import type { CalEvent, EventKind, Mode, Task } from './types';

/** What each mode shows. Switching mode changes the view and applicability, never the data. */
export interface PanelPlan {
  label: string;
  blurb: string;
  agendaKinds: EventKind[];
  /** In Recovery, an event also needs to be urgent or an appointment to appear. */
  agendaNeedsUrgencyOrAppointment: boolean;
  topThreeMax: number;
  topThreeEligible: (t: Task) => boolean;
  billWindowDays: number;
  brainDumpCollapsed: boolean;
  /** One calm line on the Day page that fits the mode. */
  accountability: string;
}

export const PANEL_PLANS: Record<Mode, PanelPlan> = {
  executive: {
    label: 'Executive',
    blurb: 'Full dashboard and every routine.',
    agendaKinds: ['work', 'appointment', 'deadline', 'commitment'],
    agendaNeedsUrgencyOrAppointment: false,
    topThreeMax: 3,
    topThreeEligible: () => true,
    billWindowDays: 14,
    brainDumpCollapsed: false,
    accountability: 'Focus on your three priorities before adding anything else.',
  },
  essential: {
    label: 'Essential',
    blurb: 'Core responsibilities only.',
    agendaKinds: ['work', 'appointment', 'deadline'],
    agendaNeedsUrgencyOrAppointment: false,
    topThreeMax: 3,
    topThreeEligible: (t) => t.essential,
    billWindowDays: 7,
    brainDumpCollapsed: false,
    accountability: 'Core responsibilities first. Everything else can wait.',
  },
  recovery: {
    label: 'Recovery',
    blurb: 'Rest, basics and urgent obligations. Nothing is lost and nothing counts against you.',
    agendaKinds: ['work', 'appointment', 'deadline', 'commitment'],
    agendaNeedsUrgencyOrAppointment: true,
    topThreeMax: 3,
    topThreeEligible: (t) => t.recoveryOk,
    billWindowDays: 3,
    brainDumpCollapsed: true,
    accountability: 'Rest and the basics. Nothing here counts against you.',
  },
};

export function visibleEvents(events: CalEvent[], mode: Mode): CalEvent[] {
  const plan = PANEL_PLANS[mode];
  return events.filter((e) => {
    if (!plan.agendaKinds.includes(e.kind)) return false;
    if (plan.agendaNeedsUrgencyOrAppointment) return e.urgent || e.kind === 'appointment';
    return true;
  });
}

import { dayKeyOf, type DayKey } from './time';
import type { AppState } from './types';
import { modeOn } from './state';

/** Events that belong to a HER day (the day they start in), in the mode's view, earliest first. */
export function agendaFor(state: AppState, day: DayKey): CalEvent[] {
  const { timeZone, dayBoundaryMinutes } = state.settings;
  const mine = state.events.filter((e) => dayKeyOf(e.startTs, timeZone, dayBoundaryMinutes) === day);
  return visibleEvents(mine, modeOn(state, day)).sort((a, b) => a.startTs - b.startTs || a.title.localeCompare(b.title));
}
