import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Expense } from '../types';
import { MonthNav } from './MonthNav';
import {
  CATEGORIES,
  PALETTE,
  currentMonthKey,
  fmtMoney,
  monthKey,
  monthLabel,
  ordinalNum,
  todayISO,
} from '../utils';

export default function Expenses() {
  const {
    expenses,
    addExpense,
    updateExpense,
    deleteExpense,
    recurring,
    addRecurring,
    deleteRecurring,
    settings,
  } = useBudget();
  const c = settings.currency;
  const [month, setMonth] = useState(currentMonthKey());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [note, setNote] = useState('');
  const [repeat, setRepeat] = useState(false);

  const monthExp = expenses
    .filter((e) => monthKey(e.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = monthExp.reduce((a, e) => a + e.amount, 0);

  const catTotals = new Map<string, number>();
  for (const e of monthExp)
    catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + e.amount);
  const catRows = [...catTotals.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = catRows.length ? catRows[0][1] : 0;

  // ledger: all expenses grouped by month (newest first)
  const groups = new Map<string, typeof expenses>();
  for (const e of [...expenses].sort((a, b) => b.date.localeCompare(a.date))) {
    const k = monthKey(e.date);
    const arr = groups.get(k) ?? [];
    arr.push(e);
    groups.set(k, arr);
  }

  const resetForm = () => {
    setEditingId(null);
    setAmount('');
    setNote('');
    setDate(todayISO());
    setCategory(CATEGORIES[0]);
    setRepeat(false);
  };

  const startEdit = (e: Expense) => {
    setEditingId(e.id);
    setAmount(String(e.amount));
    setDate(e.date);
    setCategory(e.category);
    setNote(e.note);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    if (!amt || amt <= 0 || !date) return;
    if (editingId) {
      updateExpense(editingId, {
        date,
        amount: amt,
        category,
        note: note.trim(),
      });
      resetForm();
    } else {
      addExpense({ date, amount: amt, category, note: note.trim() });
      if (repeat)
        addRecurring({
          kind: 'expense',
          label: category,
          amount: amt,
          note: note.trim(),
          dayOfMonth: new Date(date + 'T00:00:00').getDate(),
          lastGenerated: monthKey(date),
        });
      setAmount('');
      setNote('');
      setRepeat(false);
    }
    setMonth(monthKey(date));
  };

  return (
    <>
      <MonthNav
        month={month}
        earliest={expenses.reduce(
          (min, e) => (monthKey(e.date) < min ? monthKey(e.date) : min),
          currentMonthKey()
        )}
        onChange={setMonth}
      />

      <div className="card">
        <h3>{editingId ? 'Edit expense' : 'Add expense'}</h3>
        <form className="form" onSubmit={submit}>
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
          <div className="form-row">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat}>{cat}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Note (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {!editingId && (
            <label className="check">
              <input
                type="checkbox"
                checked={repeat}
                onChange={(e) => setRepeat(e.target.checked)}
              />
              Repeat monthly (e.g. rent, subscription)
            </label>
          )}
          <div className="btn-row">
            <button className="btn" type="submit">
              {editingId ? 'Update expense' : 'Add expense'}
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

      <div className="card">
        <h3>
          Total: {fmtMoney(total, c)}{' '}
          <span className="muted">({monthExp.length} entries)</span>
        </h3>
        {catRows.map(([cat, amt], i) => {
          const budget = settings.budgets[cat];
          const over = !!budget && amt > budget;
          return (
            <div className="catbar" key={cat}>
              <div className="catbar-head">
                <span>
                  {cat}
                  {over && (
                    <span className="over-badge">over budget</span>
                  )}
                </span>
                <span>
                  {fmtMoney(amt, c)}
                  {budget && (
                    <small className="muted"> / {fmtMoney(budget, c)}</small>
                  )}
                </span>
              </div>
              <div className="progress">
                <div
                  style={{
                    width: `${
                      budget
                        ? Math.min(100, (amt / budget) * 100)
                        : (amt / maxCat) * 100
                    }%`,
                    background: over
                      ? 'var(--danger)'
                      : PALETTE[i % PALETTE.length],
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Entries</h3>
        {monthExp.length === 0 ? (
          <p className="muted">Nothing logged for this month.</p>
        ) : (
          monthExp.map((e) => (
            <div className="row" key={e.id}>
              <div className="row-main">
                <span className="chip">{e.category}</span>
                <span className="row-note">
                  {e.note || '—'}
                  <small className="muted"> {e.date}</small>
                </span>
              </div>
              <span className="amt">{fmtMoney(e.amount, c)}</span>
              <button
                className="btn icon"
                onClick={() => startEdit(e)}
                aria-label="Edit expense"
              >
                ✎
              </button>
              <button
                className="btn icon"
                onClick={() => deleteExpense(e.id)}
                aria-label="Delete expense"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>

      {recurring.filter((r) => r.kind === 'expense').length > 0 && (
        <div className="card">
          <h3>Repeating expenses</h3>
          {recurring
            .filter((r) => r.kind === 'expense')
            .map((r) => (
              <div className="row" key={r.id}>
                <div className="row-main">
                  <span className="chip">{r.label}</span>
                  <span className="row-note">
                    {r.note || '—'}
                    <small className="muted">
                      {' '}
                      every {ordinalNum(r.dayOfMonth)} of the month
                    </small>
                  </span>
                </div>
                <span className="amt">{fmtMoney(r.amount, c)}/mo</span>
                <button
                  className="btn icon"
                  onClick={() => deleteRecurring(r.id)}
                  aria-label="Stop recurring"
                >
                  ×
                </button>
              </div>
            ))}
        </div>
      )}

      <div className="card">
        <h3>Ledger — all months</h3>
        {groups.size === 0 ? (
          <p className="muted">No expenses recorded yet.</p>
        ) : (
          [...groups].map(([k, items]) => {
            const gTotal = items.reduce((a, e) => a + e.amount, 0);
            return (
              <div key={k}>
                <div className="ledger-month">
                  <span>{monthLabel(k)}</span>
                  <span>{fmtMoney(gTotal, c)}</span>
                </div>
                {items.map((e) => (
                  <div className="row" key={e.id}>
                    <div className="row-main">
                      <span className="chip">{e.category}</span>
                      <span className="row-note">
                        {e.note || '—'}
                        <small className="muted"> {e.date}</small>
                      </span>
                    </div>
                    <span className="amt">{fmtMoney(e.amount, c)}</span>
                    <button
                      className="btn icon"
                      onClick={() => startEdit(e)}
                      aria-label="Edit expense"
                    >
                      ✎
                    </button>
                  </div>
                ))}
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
