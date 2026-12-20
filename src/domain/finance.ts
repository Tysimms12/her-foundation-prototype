import { addDays, compareDay, type DayKey } from './time';
import type { AppState, Bill, BillPriority } from './types';

export type BillClass = 'paid' | 'skipped' | 'overdue' | 'urgent' | 'upcoming' | 'later';

export function daysUntil(from: DayKey, to: DayKey): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function classifyBill(bill: Bill, today: DayKey, urgentWindowDays: number, upcomingWindowDays = 14): BillClass {
  if (bill.status === 'paid') return 'paid';
  if (bill.status === 'skipped') return 'skipped';
  const d = daysUntil(today, bill.dueDay);
  if (d < 0) return 'overdue';
  if (d <= urgentWindowDays) return 'urgent';
  if (d <= upcomingWindowDays) return 'upcoming';
  return 'later';
}

const PRIORITY_RANK: Record<Exclude<BillPriority, 'auto'>, number> = { critical: 0, high: 1, normal: 2, low: 3 };
const CLASS_RANK: Record<BillClass, number> = { overdue: 0, urgent: 1, upcoming: 2, later: 3, paid: 4, skipped: 5 };

/** A manual priority always wins. "auto" derives from how close or late the bill is. */
export function effectivePriorityRank(bill: Bill, cls: BillClass): number {
  if (bill.priority !== 'auto') return PRIORITY_RANK[bill.priority];
  return Math.min(CLASS_RANK[cls], 3);
}

export interface ClassifiedBill {
  bill: Bill;
  cls: BillClass;
  rank: number;
  daysUntilDue: number;
}

export function classifyAll(state: AppState, today: DayKey): ClassifiedBill[] {
  const win = state.settings.urgentWindowDays;
  return state.bills
    .map((bill) => {
      const cls = classifyBill(bill, today, win);
      return { bill, cls, rank: effectivePriorityRank(bill, cls), daysUntilDue: daysUntil(today, bill.dueDay) };
    })
    .sort((a, b) => CLASS_RANK[a.cls] - CLASS_RANK[b.cls] || a.rank - b.rank || compareDay(a.bill.dueDay, b.bill.dueDay) || a.bill.payee.localeCompare(b.bill.payee));
}

export interface FinanceSnapshot {
  overdue: ClassifiedBill[];
  urgent: ClassifiedBill[];
  upcoming: ClassifiedBill[];
  /** Sum of unpaid bills due by the horizon, counting only amounts that were entered. */
  committedCents: number;
  /** How many of those bills have no amount yet. Never silently counted as zero. */
  unknownAmountCount: number;
  availableCents: number | null;
  expectedCents: number | null;
  nextPayday: DayKey | null;
  /** available minus committed. Null when available is blank; partial when some amounts are unknown. */
  leftCents: number | null;
  leftIsPartial: boolean;
  horizon: DayKey;
}

export function snapshot(state: AppState, today: DayKey): FinanceSnapshot {
  const all = classifyAll(state, today);
  const payday = state.finance.paydayDay && compareDay(state.finance.paydayDay, today) >= 0 ? state.finance.paydayDay : null;
  const horizon = payday ?? addDays(today, 14);
  const committedBills = all.filter((c) => (c.cls === 'overdue' || c.cls === 'urgent' || c.cls === 'upcoming' || c.cls === 'later') && compareDay(c.bill.dueDay, horizon) <= 0);
  const known = committedBills.filter((c) => c.bill.amountCents !== null);
  const committedCents = known.reduce((s, c) => s + (c.bill.amountCents as number), 0);
  const unknownAmountCount = committedBills.length - known.length;
  const available = state.finance.availableCents;
  return {
    overdue: all.filter((c) => c.cls === 'overdue'),
    urgent: all.filter((c) => c.cls === 'urgent'),
    upcoming: all.filter((c) => c.cls === 'upcoming'),
    committedCents,
    unknownAmountCount,
    availableCents: available,
    expectedCents: state.finance.paydayExpectedCents,
    nextPayday: payday,
    leftCents: available === null ? null : available - committedCents,
    leftIsPartial: unknownAmountCount > 0,
    horizon,
  };
}

export function formatMoney(cents: number | null): string {
  if (cents === null) return 'not entered';
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
}

export function parseMoneyInput(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, '');
  if (cleaned === '') return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 100);
}

export function markBillPaid(state: AppState, id: string, today: DayKey): AppState {
  return { ...state, bills: state.bills.map((b) => (b.id === id ? { ...b, status: 'paid', paidDay: today } : b)) };
}

export function setBillPriority(state: AppState, id: string, priority: BillPriority): AppState {
  return { ...state, bills: state.bills.map((b) => (b.id === id ? { ...b, priority } : b)) };
}

export function addBill(state: AppState, bill: Bill): AppState {
  return { ...state, bills: [...state.bills, bill] };
}

/** Edit the money snapshot inputs. Blank means "not entered", never zero. */
export function updateFinance(state: AppState, patch: Partial<AppState['finance']>): AppState {
  const next = { ...state.finance, ...patch };
  const bad = (c: number | null) => c !== null && (!Number.isFinite(c) || c < 0 || c > 1e10);
  if (bad(next.availableCents) || bad(next.paydayExpectedCents)) return state;
  if (next.paydayDay !== null && !/^\d{4}-\d{2}-\d{2}$/.test(next.paydayDay)) return state;
  return { ...state, finance: next };
}
