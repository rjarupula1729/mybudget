import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Emi } from '../types';
import {
  currentMonthKey,
  dayOrdinal,
  fmtMoney,
  monthKey,
  monthLabel,
  monthsBetween,
  monthsUntil,
  shiftMonth,
  todayISO,
} from '../utils';

const isActive = (e: Emi) => !e.endDate || monthsUntil(e.endDate) > 0;

/** Monthly payment rows from the first EMI month to the end (or +12 months if open-ended). */
function schedule(e: Emi) {
  const start = monthKey(e.date);
  const cur = currentMonthKey();
  const end = e.endDate ? monthKey(e.endDate) : shiftMonth(cur, 11);
  const day = new Date(e.date + 'T00:00:00').getDate();
  const todayDay = new Date().getDate();
  const rows: { key: string; paid: boolean }[] = [];
  for (let k = start; k <= end && rows.length < 720; k = shiftMonth(k, 1)) {
    rows.push({ key: k, paid: k < cur || (k === cur && day <= todayDay) });
  }
  return rows;
}

export default function Emis() {
  const {
    emis,
    addEmi,
    updateEmi,
    deleteEmi,
    addRecurring,
    settings,
  } = useBudget();
  const c = settings.currency;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [endDate, setEndDate] = useState('');
  const [logExpense, setLogExpense] = useState(false);

  const active = emis.filter(isActive);
  const finished = emis.filter((e) => !isActive(e));
  const monthlyTotal = active.reduce((a, e) => a + e.amount, 0);
  const remainingTotal = active.reduce(
    (a, e) => a + (e.endDate ? e.amount * monthsUntil(e.endDate) : 0),
    0
  );
  const hasOpenEnded = active.some((e) => !e.endDate);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAmount('');
    setDate(todayISO());
    setEndDate('');
  };

  const startEdit = (e: Emi) => {
    setEditingId(e.id);
    setName(e.name);
    setAmount(String(e.amount));
    setDate(e.date);
    setEndDate(e.endDate ?? '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    if (!name.trim() || !amt || amt <= 0 || !date) return;
    const fields = {
      name: name.trim(),
      amount: amt,
      date,
      endDate: endDate || undefined,
    };
    if (editingId) {
      updateEmi(editingId, fields);
      resetForm();
    } else {
      addEmi(fields);
      if (logExpense)
        addRecurring({
          kind: 'expense',
          label: name.trim(),
          amount: amt,
          note: 'EMI',
          dayOfMonth: new Date(date + 'T00:00:00').getDate(),
          lastGenerated: monthKey(date),
        });
      resetForm();
    }
  };

  return (
    <>
      <h2 className="page-title">EMIs & loans</h2>

      <div className="stats">
        <div className="card stat">
          <span className="stat-label">Monthly EMI outflow</span>
          <span className="stat-value">{fmtMoney(monthlyTotal, c)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Still to pay</span>
          <span className="stat-value">
            {fmtMoney(remainingTotal, c)}
            {hasOpenEnded && (
              <small className="stat-sub">excl. ongoing EMIs</small>
            )}
          </span>
        </div>
      </div>

      <div className="card">
        <h3>{editingId ? 'Edit EMI' : 'Add EMI'}</h3>
        <form className="form" onSubmit={submit}>
          <input
            type="text"
            placeholder="Name (e.g. Home loan, Bike loan)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="form-row">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              placeholder={`Monthly amount (${c})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <label className="field">
              <span className="field-label">EMI date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">
              Last EMI date (optional, if known)
            </span>
            <input
              type="date"
              value={endDate}
              min={date || undefined}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
          {!editingId && (
            <label className="check">
              <input
                type="checkbox"
                checked={logExpense}
                onChange={(e) => setLogExpense(e.target.checked)}
              />
              Repeat monthly (e.g. EMI)
            </label>
          )}
          <div className="btn-row">
            <button className="btn" type="submit">
              {editingId ? 'Update EMI' : 'Add EMI'}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn secondary"
                onClick={resetForm}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>

      {active.length === 0 && finished.length === 0 && (
        <p className="muted center">No EMIs added yet.</p>
      )}

      {active.map((e) => {
        const left = e.endDate ? monthsUntil(e.endDate) : 0;
        const paidPct = e.endDate
          ? Math.min(
              100,
              Math.max(
                0,
                Math.round(
                  ((monthsBetween(e.date, e.endDate) - left) /
                    monthsBetween(e.date, e.endDate)) *
                    100
                )
              )
            )
          : null;
        return (
          <div className="card" key={e.id}>
            <div className="emi-head">
              <div>
                <strong>{e.name}</strong>
                <div className="muted">
                  {fmtMoney(e.amount, c)}/mo · on the {dayOrdinal(e.date)}
                  {e.endDate
                    ? ` · ends ${monthLabel(e.endDate.slice(0, 7))}`
                    : ' · no end date'}
                </div>
              </div>
              <div className="emi-right">
                <span className="badge">
                  {e.endDate ? `${left} left` : 'Ongoing'}
                </span>
                <button
                  className="btn icon"
                  onClick={() => startEdit(e)}
                  aria-label="Edit EMI"
                >
                  ✎
                </button>
                <button
                  className="btn icon"
                  onClick={() => deleteEmi(e.id)}
                  aria-label="Delete EMI"
                >
                  ×
                </button>
              </div>
            </div>
            {paidPct !== null && (
              <>
                <div className="progress">
                  <div style={{ width: `${paidPct}%` }} />
                </div>
                <div className="muted small">
                  {paidPct}% paid · {fmtMoney(e.amount * left, c)} remaining
                </div>
              </>
            )}
            <details className="ledger">
              <summary>Payment ledger</summary>
              {schedule(e).map((r) => (
                <div className="row" key={r.key}>
                  <div className="row-main">
                    <span className="row-note">{monthLabel(r.key)}</span>
                  </div>
                  <span className="amt">{fmtMoney(e.amount, c)}</span>
                  <span className={r.paid ? 'status-paid' : 'status-due'}>
                    {r.paid ? 'paid' : 'upcoming'}
                  </span>
                </div>
              ))}
            </details>
          </div>
        );
      })}

      {finished.length > 0 && (
        <div className="card">
          <h3>Completed</h3>
          {finished.map((e) => (
            <div className="row" key={e.id}>
              <div className="row-main">
                <span>
                  {e.name}
                  <small className="muted">
                    {' '}
                    ended {monthLabel(e.endDate!.slice(0, 7))}
                  </small>
                </span>
              </div>
              <span className="amt">{fmtMoney(e.amount, c)}/mo</span>
              <button
                className="btn icon"
                onClick={() => startEdit(e)}
                aria-label="Edit EMI"
              >
                ✎
              </button>
              <button
                className="btn icon"
                onClick={() => deleteEmi(e.id)}
                aria-label="Delete EMI"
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
