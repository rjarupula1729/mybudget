import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Income as IncomeEntry } from '../types';
import { MonthNav } from './MonthNav';
import {
  INCOME_SOURCES,
  currentMonthKey,
  fmtMoney,
  monthKey,
  ordinalNum,
  todayISO,
} from '../utils';

export default function Income() {
  const {
    incomes,
    addIncome,
    updateIncome,
    deleteIncome,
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
  const [source, setSource] = useState(INCOME_SOURCES[0]);
  const [customSrc, setCustomSrc] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [addOpen, setAddOpen] = useState(true);

  const extraSrcs = [
    ...new Set(incomes.map((i) => i.source)),
  ].filter((s) => !INCOME_SOURCES.includes(s));

  const monthInc = incomes
    .filter((i) => monthKey(i.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = monthInc.reduce((a, i) => a + i.amount, 0);

  const resetForm = () => {
    setEditingId(null);
    setAmount('');
    setDate(todayISO());
    setSource(INCOME_SOURCES[0]);
    setCustomSrc('');
    setRepeat(false);
    setAddOpen(false);
  };

  const startEdit = (i: IncomeEntry) => {
    setAddOpen(true);
    setEditingId(i.id);
    setAmount(String(i.amount));
    setDate(i.date);
    setSource(i.source);
    setCustomSrc(INCOME_SOURCES.includes(i.source) ? '' : i.source);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    const src =
      source === 'Other' && customSrc.trim() ? customSrc.trim() : source;
    if (!amt || amt <= 0 || !date || !src) return;
    if (editingId) {
      updateIncome(editingId, { date, amount: amt, source: src });
      resetForm();
    } else {
      addIncome({ date, amount: amt, source: src });
      if (repeat)
        addRecurring({
          kind: 'income',
          label: src,
          amount: amt,
          note: '',
          dayOfMonth: new Date(date + 'T00:00:00').getDate(),
          lastGenerated: monthKey(date),
        });
      resetForm();
    }
    setMonth(monthKey(date));
  };

  return (
    <>
      <MonthNav
        month={month}
        earliest={incomes.reduce(
          (min, i) => (monthKey(i.date) < min ? monthKey(i.date) : min),
          currentMonthKey()
        )}
        onChange={setMonth}
      />

      <details
        className="card collapse"
        open={addOpen}
        onToggle={(e) => setAddOpen(e.currentTarget.open)}
      >
        <summary>
          <h3>{editingId ? 'Edit income' : 'Add income'}</h3>
        </summary>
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
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {[...INCOME_SOURCES, ...extraSrcs].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {source === 'Other' && (
            <input
              type="text"
              placeholder="Name it (e.g. Rental) — saved to your list"
              value={customSrc}
              onChange={(e) => setCustomSrc(e.target.value)}
            />
          )}
          {!editingId && (
            <label className="check">
              <input
                type="checkbox"
                checked={repeat}
                onChange={(e) => setRepeat(e.target.checked)}
              />
              Repeat monthly (e.g. salary)
            </label>
          )}
          <div className="btn-row">
            <button className="btn mini" type="submit">
              {editingId ? 'Update income' : 'Add income'}
            </button>
            {editingId && (
              <button
                type="button"
                className="btn mini"
                onClick={resetForm}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </details>

      <div className="card">
        <h3>
          Total: {fmtMoney(total, c)}{' '}
          <span className="muted">({monthInc.length} entries)</span>
        </h3>
        {monthInc.length === 0 ? (
          <p className="muted">
            No income logged for this month. The default income in Settings is
            used until you add one.
          </p>
        ) : (
          monthInc.map((i) => (
            <div className="row" key={i.id}>
              <div className="row-main">
                <span className="chip">{i.source}</span>
                <span className="row-note">
                  <small className="muted">{i.date}</small>
                </span>
              </div>
              <span className="amt">{fmtMoney(i.amount, c)}</span>
              <button
                className="btn icon"
                onClick={() => startEdit(i)}
                aria-label="Edit income"
              >
                ✎
              </button>
              <button
                className="btn icon"
                onClick={() => deleteIncome(i.id)}
                aria-label="Delete income"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>

      {recurring.filter((r) => r.kind === 'income').length > 0 && (
        <div className="card">
          <h3>Repeating income</h3>
          {recurring
            .filter((r) => r.kind === 'income')
            .map((r) => (
              <div className="row" key={r.id}>
                <div className="row-main">
                  <span className="chip">{r.label}</span>
                  <span className="row-note">
                    <small className="muted">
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
    </>
  );
}
