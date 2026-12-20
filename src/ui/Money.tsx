import { useState } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { addBill, classifyAll, formatMoney, markBillPaid, parseMoneyInput, setBillPriority, snapshot, updateFinance, type BillClass } from '../domain/finance';
import type { BillPriority } from '../domain/types';

const GROUPS: { cls: BillClass[]; title: string }[] = [
  { cls: ['overdue'], title: 'Overdue' },
  { cls: ['urgent'], title: 'Due soon' },
  { cls: ['upcoming'], title: 'Coming up' },
  { cls: ['later'], title: 'Later' },
  { cls: ['paid', 'skipped'], title: 'Paid or skipped' },
];

export function Money() {
  const { state, today, update, announce, uid } = useStore();
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState('');
  if (!state.settings.financeEnabled) {
    return <div className="grid"><Card id="money-off" title="Bill Priority Center"><p className="empty">Money tracking is off. Saved bills are kept. Turn it back on in More.</p></Card></div>;
  }
  const all = classifyAll(state, today);
  const snap = snapshot(state, today);

  const add = () => {
    const parsed = parseMoneyInput(amount);
    if (!payee.trim()) return setError('Enter who the bill is for.');
    if (amount.trim() !== '' && parsed === null) return setError('Enter the amount as a number such as 84.50, or leave it blank.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return setError('Choose a due date.');
    setError('');
    update((s) => addBill(s, { id: uid('b'), payee: payee.trim().slice(0, 80), amountCents: parsed, dueDay: due, status: 'unpaid', priority: 'auto', paidDay: null }));
    announce(`Added bill ${payee.trim()}`);
    setPayee(''); setAmount(''); setDue('');
  };

  return (
    <div className="grid">
      <Card id="snapshot" title="This pay period">
        <label className="field inline"><span>Available now</span>
          <input type="text" inputMode="decimal" defaultValue={state.finance.availableCents === null ? '' : (state.finance.availableCents / 100).toFixed(2)} placeholder="Not entered" aria-label="Available now, dollars"
            onBlur={(e) => { const v = e.target.value; update((s) => updateFinance(s, { availableCents: v.trim() === '' ? null : parseMoneyInput(v) ?? s.finance.availableCents })); }} />
        </label>
        <label className="field inline"><span>Next payday</span>
          <input type="date" value={state.finance.paydayDay ?? ''} onChange={(e) => update((s) => updateFinance(s, { paydayDay: e.target.value || null }))} />
        </label>
        <dl className="facts">
          <div><dt>Bills due by {snap.nextPayday ? 'payday' : 'two weeks'}</dt><dd>{formatMoney(snap.committedCents)}</dd></div>
          <div><dt>{snap.leftIsPartial ? 'Left so far' : 'Left'}</dt><dd>{formatMoney(snap.leftCents)}</dd></div>
        </dl>
        {snap.unknownAmountCount > 0 && <p className="hint">{snap.unknownAmountCount} {snap.unknownAmountCount === 1 ? 'bill has' : 'bills have'} no amount yet, so the total is incomplete. Missing amounts are never counted as zero.</p>}
      </Card>

      {GROUPS.map(({ cls, title }) => {
        const rows = all.filter((c) => cls.includes(c.cls));
        if (rows.length === 0) return null;
        return (
          <Card key={title} id={`bills-${cls[0]}`} title={title}>
            <ul className="list">
              {rows.map(({ bill, daysUntilDue }) => (
                <li key={bill.id} className="row wrap">
                  <span className="grow">
                    <strong>{bill.payee}</strong>
                    <span className="hint"> {bill.amountCents === null ? 'Amount not entered' : formatMoney(bill.amountCents)} · due {bill.dueDay}{bill.status === 'unpaid' && (daysUntilDue < 0 ? `, ${-daysUntilDue} ${daysUntilDue === -1 ? 'day' : 'days'} late` : daysUntilDue === 0 ? ', today' : '')}</span>
                  </span>
                  {bill.status === 'unpaid' && (
                    <span className="actions">
                      <label className="field inline compact"><span className="sr">Priority for {bill.payee}</span>
                        <select value={bill.priority} onChange={(e) => update((s) => setBillPriority(s, bill.id, e.target.value as BillPriority))}>
                          <option value="auto">Priority: automatic</option><option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
                        </select>
                      </label>
                      <button type="button" className="btn primary" aria-label={`Paid: ${bill.payee}`} onClick={() => { update((s, c) => markBillPaid(s, bill.id, c.today)); announce(`${bill.payee} marked paid`); }}>Paid</button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}

      <Card id="add-bill" title="Add a bill">
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="field"><span>Payee</span><input type="text" value={payee} onChange={(e) => setPayee(e.target.value)} autoComplete="off" /></label>
          <label className="field"><span>Amount (optional)</span><input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" /></label>
          <label className="field"><span>Due date</span><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          {error && <p role="alert" className="alert">{error}</p>}
          <button type="submit" className="btn primary">Add bill</button>
        </form>
      </Card>
    </div>
  );
}
