import { classifyBill, classifyAll, snapshot, parseMoneyInput, formatMoney, setBillPriority, markBillPaid, daysUntil } from '../../src/domain/finance';
import { seedState } from '../../src/domain/fixtures';
import { emptyState } from '../../src/domain/state';
import type { Bill } from '../../src/domain/types';

const TZ = 'America/New_York';
const D = '2027-01-11';
const bill = (over: Partial<Bill>): Bill => ({ id: 'x', payee: 'Sample', amountCents: 1000, dueDay: D, status: 'unpaid', priority: 'auto', paidDay: null, ...over });

describe('bill priority center', () => {
  it('classifies overdue, urgent, upcoming and later', () => {
    expect(classifyBill(bill({ dueDay: '2027-01-10' }), D, 3)).toBe('overdue');
    expect(classifyBill(bill({ dueDay: D }), D, 3)).toBe('urgent');
    expect(classifyBill(bill({ dueDay: '2027-01-14' }), D, 3)).toBe('urgent');
    expect(classifyBill(bill({ dueDay: '2027-01-15' }), D, 3)).toBe('upcoming');
    expect(classifyBill(bill({ dueDay: '2027-01-25' }), D, 3)).toBe('upcoming');
    expect(classifyBill(bill({ dueDay: '2027-01-26' }), D, 3)).toBe('later');
    expect(classifyBill(bill({ status: 'paid', dueDay: '2027-01-01' }), D, 3)).toBe('paid');
  });

  it('handles month and year ends', () => {
    expect(daysUntil('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysUntil('2027-02-27', '2027-03-01')).toBe(2);
    expect(classifyBill(bill({ dueDay: '2027-01-01' }), '2026-12-31', 3)).toBe('urgent');
  });

  it('a manual priority overrides the automatic order within a group', () => {
    let s = emptyState(TZ);
    s = { ...s, bills: [bill({ id: 'a', payee: 'A', dueDay: '2027-01-17' }), bill({ id: 'b', payee: 'B', dueDay: '2027-01-16' })] };
    expect(classifyAll(s, D).map((c) => c.bill.id)).toEqual(['b', 'a']);
    s = setBillPriority(s, 'a', 'critical');
    expect(classifyAll(s, D).map((c) => c.bill.id)).toEqual(['a', 'b']);
  });

  it('never treats a blank amount as zero', () => {
    let s = emptyState(TZ);
    s = {
      ...s,
      bills: [bill({ id: 'a', amountCents: 5000, dueDay: '2027-01-12' }), bill({ id: 'b', amountCents: null, dueDay: '2027-01-13' }), bill({ id: 'c', amountCents: 0, dueDay: '2027-01-14' })],
      finance: { availableCents: 20000, paydayDay: '2027-01-18', paydayExpectedCents: null },
    };
    const snap = snapshot(s, D);
    expect(snap.committedCents).toBe(5000);
    expect(snap.unknownAmountCount).toBe(1); // only the blank one; a real $0.00 is a known amount
    expect(snap.leftCents).toBe(15000);
    expect(snap.leftIsPartial).toBe(true);
    expect(formatMoney(null)).toBe('not entered');
    expect(formatMoney(0)).toBe('$0.00');
  });

  it('left-over is null (not zero) when no available balance was entered', () => {
    const s = { ...seedState(D, TZ), finance: { availableCents: null, paydayDay: null, paydayExpectedCents: null } };
    expect(snapshot(s, D).leftCents).toBeNull();
  });

  it('counts only bills due by the next payday; falls back to 14 days without one', () => {
    const s = seedState(D, TZ); // payday +7 days; bills at -2, +2, +6, +11
    const snap = snapshot(s, D);
    expect(snap.nextPayday).toBe('2027-01-18');
    expect(snap.committedCents).toBe(8450 + 120000); // overdue power + rent; phone has no amount; streaming is after payday
    expect(snap.unknownAmountCount).toBe(1);
    const noPay = snapshot({ ...s, finance: { ...s.finance, paydayDay: null } }, D);
    expect(noPay.committedCents).toBe(8450 + 120000 + 1299);
  });

  it('a past payday date is ignored as the horizon', () => {
    const s = { ...seedState(D, TZ), finance: { availableCents: 1, paydayDay: '2027-01-01', paydayExpectedCents: null } };
    expect(snapshot(s, D).nextPayday).toBeNull();
  });

  it('marking paid removes a bill from the committed total', () => {
    let s = seedState(D, TZ);
    const before = snapshot(s, D).committedCents;
    s = markBillPaid(s, 'b1', D);
    expect(snapshot(s, D).committedCents).toBe(before - 8450);
  });

  it('parses money input strictly', () => {
    expect(parseMoneyInput('$1,234.50')).toBe(123450);
    expect(parseMoneyInput('12')).toBe(1200);
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
    expect(parseMoneyInput('1.234')).toBeNull();
  });
});
