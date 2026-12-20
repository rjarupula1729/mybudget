import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Lent } from '../types';
import { fmtMoney, todayISO } from '../utils';

const DAY = 86_400_000;
const REMIND_EVERY = 15;

function daysSince(iso: string): number {
  return Math.max(
    0,
    Math.floor((Date.now() - new Date(iso + 'T00:00:00').getTime()) / DAY)
  );
}

function outstanding(l: Lent): number {
  return l.amount - l.repaid.reduce((a, r) => a + r.amount, 0);
}

export default function Lends() {
  const { lents, addLent, addRepayment, deleteLent, settings } = useBudget();
  const c = settings.currency;
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [repayFor, setRepayFor] = useState<string | null>(null);
  const [repayAmt, setRepayAmt] = useState('');

  const active = lents.filter((l) => outstanding(l) > 0);
  const settled = lents.filter((l) => outstanding(l) <= 0);
  const totalOut = active.reduce((a, l) => a + outstanding(l), 0);
  const dueFollowUp = active.filter(
    (l) => daysSince(l.date) >= REMIND_EVERY
  ).length;

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    if (!person.trim() || !amt || amt <= 0 || !date) return;
    addLent({ person: person.trim(), amount: amt, date, note: note.trim() });
    setPerson('');
    setAmount('');
    setNote('');
  };

  const submitRepay = (l: Lent) => {
    const amt = parseFloat(repayAmt);
    if (!amt || amt <= 0) return;
    addRepayment(l.id, todayISO(), Math.min(amt, outstanding(l)));
    setRepayFor(null);
    setRepayAmt('');
  };

  return (
    <>
      <h2 className="page-title">Money lent</h2>

      <div className="stats">
        <div className="card stat">
          <span className="stat-label">Outstanding</span>
          <span className="stat-value">
            {fmtMoney(totalOut, c)}
            <small className="stat-sub">
              {active.length} loan{active.length === 1 ? '' : 's'}
            </small>
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Follow-ups due</span>
          <span className="stat-value">
            {dueFollowUp}
            <small className="stat-sub">every {REMIND_EVERY} days</small>
          </span>
        </div>
      </div>

      <div className="card">
        <h3>Lend money</h3>
        <form className="form" onSubmit={submit}>
          <input
            type="text"
            placeholder="Person's name"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            required
          />
          <div className="form-row">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              placeholder={`Amount (${c})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <input
            type="text"
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="btn-row">
            <button className="btn" type="submit">
              Add loan
            </button>
          </div>
        </form>
      </div>

      {lents.length === 0 && (
        <p className="muted center">Nothing lent to anyone yet.</p>
      )}

      {active.map((l) => {
        const days = daysSince(l.date);
        const cycle = Math.floor(days / REMIND_EVERY);
        const due = cycle >= 1;
        const nextIn = REMIND_EVERY - (days % REMIND_EVERY);
        return (
          <div className="card" key={l.id} id={`lent-${l.id}`}>
            <div className="emi-head">
              <div>
                <strong>{l.person}</strong>
                <div className="muted">
                  {fmtMoney(outstanding(l), c)} pending · lent {l.date}
                  {l.note ? ` · ${l.note}` : ''}
                </div>
              </div>
              <div className="emi-right">
                <span className={`badge ${due ? 'badge-warn' : ''}`}>
                  {due
                    ? `follow-up #${cycle} due`
                    : `day ${days} · next in ${nextIn}d`}
                </span>
                <button
                  className="btn icon"
                  onClick={() => deleteLent(l.id)}
                  aria-label="Delete loan"
                >
                  ×
                </button>
              </div>
            </div>
            {l.repaid.length > 0 && (
              <div className="muted small">
                Repaid {fmtMoney(l.amount - outstanding(l), c)} of{' '}
                {fmtMoney(l.amount, c)} · {days} days ago
              </div>
            )}
            {repayFor === l.id ? (
              <div className="topup">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="1"
                  placeholder={`Repay amount (${c})`}
                  value={repayAmt}
                  onChange={(e) => setRepayAmt(e.target.value)}
                  autoFocus
                />
                <button className="btn" onClick={() => submitRepay(l)}>
                  Save
                </button>
                <button
                  className="btn secondary"
                  onClick={() => setRepayFor(null)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="btn-row">
                <button
                  className="btn secondary"
                  onClick={() => {
                    setRepayFor(l.id);
                    setRepayAmt(String(outstanding(l)));
                  }}
                >
                  Record repayment
                </button>
              </div>
            )}
          </div>
        );
      })}

      {settled.length > 0 && (
        <div className="card">
          <h3>Settled</h3>
          {settled.map((l) => (
            <div className="row" key={l.id}>
              <div className="row-main">
                <span>
                  {l.person}
                  <small className="muted">
                    {' '}
                    {fmtMoney(l.amount, c)} · {l.repaid.length} repayment
                    {l.repaid.length === 1 ? '' : 's'}
                  </small>
                </span>
              </div>
              <span className="chip">settled</span>
              <button
                className="btn icon"
                onClick={() => deleteLent(l.id)}
                aria-label="Delete loan"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
