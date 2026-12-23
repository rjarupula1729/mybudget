import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Expense } from '../types';
import { parseSmsText, type ParsedTxn } from '../sms';
import { MonthNav } from './MonthNav';
import {
  CATEGORIES,
  PALETTE,
  currentMonthKey,
  daysInMonth,
  fmtMoney,
  isoDaysAgo,
  monthKey,
  ordinalNum,
  todayISO,
} from '../utils';

export default function Expenses({
  sharedSms,
  quickAdd,
}: {
  sharedSms?: string | null;
  quickAdd?: boolean;
}) {
  const {
    expenses,
    addExpense,
    updateExpense,
    deleteExpense,
    recurring,
    addRecurring,
    updateRecurring,
    deleteRecurring,
    addLent,
    settings,
  } = useBudget();
  const c = settings.currency;
  const [month, setMonth] = useState(currentMonthKey());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dupeId, setDupeId] = useState<string | null>(null);
  const [dupeMsg, setDupeMsg] = useState<string | null>(null);
  const [pendingAdd, setPendingAdd] = useState<{
    amount: number;
    category: string;
  } | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [customCat, setCustomCat] = useState('');
  const [note, setNote] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [search, setSearch] = useState('');
  const [recEdit, setRecEdit] = useState<string | null>(null);
  const [recAmt, setRecAmt] = useState('');
  const [recDay, setRecDay] = useState('');
  const [addOpen, setAddOpen] = useState(!!quickAdd);
  const [split, setSplit] = useState(false);
  const [splitNames, setSplitNames] = useState('');
  const [smsText, setSmsText] = useState(sharedSms ?? '');
  const [smsOpen, setSmsOpen] = useState(!!sharedSms);
  const [parsed, setParsed] = useState<
    { t: ParsedTxn; include: boolean }[] | null
  >(() => {
    if (!sharedSms) return null;
    return parseSmsText(sharedSms).map((t) => ({
      t,
      include: t.kind === 'debit',
    }));
  });

  const monthExp = expenses
    .filter((e) => monthKey(e.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date));
  const query = search.trim().toLowerCase();
  const [view, setView] = useState<'month' | '30d' | 'last'>('month');
  const [lastN, setLastN] = useState(20);
  const shown = query
    ? expenses
        .filter(
          (e) =>
            e.note.toLowerCase().includes(query) ||
            e.category.toLowerCase().includes(query) ||
            String(e.amount).includes(query)
        )
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 50)
    : view === 'month'
      ? monthExp
      : view === '30d'
        ? expenses
            .filter((e) => e.date >= isoDaysAgo(30))
            .sort((a, b) => b.date.localeCompare(a.date))
        : [...expenses]
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, lastN);
  // most-repeated (category, note, amount) combos → one-tap fill chips
  const freqTop = (() => {
    const m = new Map<
      string,
      { cat: string; note: string; amount: number; n: number }
    >();
    for (const e of expenses) {
      const key = `${e.category}|${e.note}|${e.amount}`;
      const cur = m.get(key);
      if (cur) cur.n++;
      else
        m.set(key, {
          cat: e.category,
          note: e.note,
          amount: e.amount,
          n: 1,
        });
    }
    return [...m.values()]
      .filter((x) => x.n >= 2)
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
  })();

  const dayGroups: { date: string; items: Expense[]; total: number }[] = [];
  for (const e of shown) {
    const g = dayGroups[dayGroups.length - 1];
    if (g && g.date === e.date) {
      g.items.push(e);
      g.total += e.amount;
    } else {
      dayGroups.push({ date: e.date, items: [e], total: e.amount });
    }
  }
  const total = monthExp.reduce((a, e) => a + e.amount, 0);

  const extraCats = [
    ...new Set(expenses.map((e) => e.category)),
  ].filter((cat) => !(CATEGORIES as readonly string[]).includes(cat));

  const catTotals = new Map<string, number>();
  for (const e of monthExp)
    catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + e.amount);
  const catRows = [...catTotals.entries()];
  // untouched budgets still get a meter — an empty bar is information too
  for (const cat of Object.keys(settings.budgets))
    if (settings.budgets[cat] && !catTotals.has(cat))
      catRows.push([cat, 0]);
  catRows.sort((a, b) => b[1] - a[1]);
  const maxCat = catRows.length ? catRows[0][1] : 0;
  // budget pacing: how far into the shown month we are (past months = done)
  const isCurMonth = month === currentMonthKey();
  const elapsedPct = isCurMonth
    ? (new Date().getDate() / daysInMonth(month)) * 100
    : 100;

  const resetForm = () => {
    setEditingId(null);
    setAmount('');
    setNote('');
    setDate(todayISO());
    setCategory(CATEGORIES[0]);
    setCustomCat('');
    setRepeat(false);
    setSplit(false);
    setSplitNames('');
    setPendingAdd(null);
    setAddOpen(false);
  };

  const startEdit = (e: Expense) => {
    setAddOpen(true);
    setEditingId(e.id);
    setAmount(String(e.amount));
    setDate(e.date);
    setCategory(e.category);
    setCustomCat(
      CATEGORIES.includes(e.category as (typeof CATEGORIES)[number])
        ? ''
        : e.category
    );
    setNote(e.note);
    document
      .querySelector('main')
      ?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    const cat =
      category === 'Other' && customCat.trim() ? customCat.trim() : category;
    if (!amt || amt <= 0 || !date || !cat) return;
    // split bill: your share stays as an expense, each friend's share
    // becomes a lend record in the ledger
    if (!editingId && split) {
      const names = splitNames
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!names.length) return;
      const share = Math.round((amt / (names.length + 1)) * 100) / 100;
      addExpense({
        date,
        amount: share,
        category: cat,
        note: note.trim(),
      });
      for (const p of names)
        addLent({
          person: p,
          amount: share,
          date,
          note: `Split ${note.trim() || cat}`,
          borrowed: false,
        });
      resetForm();
      setMonth(monthKey(date));
      return;
    }
    if (editingId) {
      updateExpense(editingId, {
        date,
        amount: amt,
        category: cat,
        note: note.trim(),
      });
      resetForm();
    } else {
      const dupe = expenses.find(
        (e) =>
          monthKey(e.date) === monthKey(date) && e.category === cat
      );
      if (dupe) {
        setPendingAdd({ amount: amt, category: cat });
        setMonth(monthKey(dupe.date));
        setDupeId(dupe.id);
        setSearch('');
        setDupeMsg(
          `${cat} already added this month — edit it, or tap "Add anyway" to log another.`
        );
        window.setTimeout(() => {
          document
            .getElementById(`exp-${dupe.id}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 50);
        window.setTimeout(() => setDupeId(null), 2600);
        return;
      }
      addExpense({ date, amount: amt, category: cat, note: note.trim() });
      if (repeat)
        addRecurring({
          kind: 'expense',
          label: cat,
          amount: amt,
          note: note.trim(),
          dayOfMonth: new Date(date + 'T00:00:00').getDate(),
          lastGenerated: monthKey(date),
        });
      resetForm();
    }
    setMonth(monthKey(date));
  };

  const addAnyway = () => {
    if (!pendingAdd) return;
    addExpense({
      date,
      amount: pendingAdd.amount,
      category: pendingAdd.category,
      note: note.trim(),
    });
    setPendingAdd(null);
    setDupeMsg(null);
    resetForm();
    setMonth(monthKey(date));
  };

  const runParse = () => {
    const found = parseSmsText(smsText);
    setParsed(
      found.map((t) => ({ t, include: t.kind === 'debit' }))
    );
  };

  const addParsed = () => {
    if (!parsed) return;
    const chosen = parsed.filter((p) => p.include && p.t.kind === 'debit');
    for (const { t } of chosen) {
      const bits = [
        t.merchant || 'SMS import',
        t.bank,
        t.instrument !== 'Unknown' ? t.instrument : '',
      ].filter(Boolean);
      addExpense({
        date: t.date,
        amount: t.amount,
        category: 'Online paid',
        note: bits.join(' · '),
      });
      setMonth(monthKey(t.date));
    }
    setParsed(null);
    setSmsText('');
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

      <div className="btn-row">
        <button
          className="btn mini"
          onClick={() => setAddOpen((o) => !o)}
        >
          {addOpen ? '− Add expense' : '+ Add expense'}
        </button>
      </div>

      {addOpen && (
      <details
        className="card collapse"
        open
        onToggle={(e) => setAddOpen(e.currentTarget.open)}
      >
        <summary>
          <h3>{editingId ? 'Edit expense' : 'Add expense'}</h3>
        </summary>
        {!editingId && freqTop.length > 0 && (
          <div
            className="chart-toggle"
            style={{ marginBottom: 8, flexWrap: 'wrap' }}
          >
            {freqTop.map((f) => (
              <button
                key={`${f.cat}|${f.note}|${f.amount}`}
                type="button"
                className="ct-btn"
                onClick={() => {
                  setAmount(String(f.amount));
                  setNote(f.note);
                  setCategory(
                    (CATEGORIES as readonly string[]).includes(f.cat)
                      ? (f.cat as (typeof CATEGORIES)[number])
                      : 'Other'
                  );
                  setCustomCat(
                    (CATEGORIES as readonly string[]).includes(f.cat)
                      ? ''
                      : f.cat
                  );
                }}
              >
                {f.note || f.cat} {fmtMoney(f.amount, c)}
              </button>
            ))}
          </div>
        )}
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              autoFocus={quickAdd}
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
              {[...CATEGORIES, ...extraCats].map((cat) => (
                <option key={cat}>{cat}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Note (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {category === 'Other' && (
              <input
                type="text"
                placeholder="Name it (e.g. Gift) — saved to your list"
                value={customCat}
                onChange={(e) => setCustomCat(e.target.value)}
              />
            )}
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
          {!editingId && (
            <label className="check">
              <input
                type="checkbox"
                checked={split}
                onChange={(e) => setSplit(e.target.checked)}
              />
              Split with friends — lend each their share
            </label>
          )}
          {split && !editingId && (
            <input
              type="text"
              placeholder="Friends' names, comma-separated — e.g. Raj, Meena"
              value={splitNames}
              onChange={(e) => setSplitNames(e.target.value)}
            />
          )}
          {dupeMsg && <p className="dupe-msg">{dupeMsg}</p>}
          <div className="btn-row">
            {pendingAdd && (
              <button
                type="button"
                className="btn mini"
                onClick={addAnyway}
              >
                Add anyway
              </button>
            )}
            <button className="btn mini" type="submit">
              {editingId ? 'Update expense' : 'Add expense'}
            </button>
            <button
              type="button"
              className="btn mini"
              onClick={resetForm}
            >
              Cancel
            </button>
          </div>
        </form>
      </details>
      )}

      <details
        className="card collapse"
        open={smsOpen}
        onToggle={(e) => setSmsOpen(e.currentTarget.open)}
      >
        <summary>
          <h3>Import bank SMS</h3>
        </summary>
        <p className="muted small">
          Paste transaction SMS text — debits become expenses under
          “Online paid”, tagged SB account or credit card.
        </p>
        <textarea
          className="sms-text"
          rows={4}
          placeholder="e.g. Rs.1,250.00 debited from A/c XX1234 on 15-Dec-26 at AMAZON.IN. Avl Bal Rs…"
          value={smsText}
          onChange={(e) => setSmsText(e.target.value)}
        />
        <div className="btn-row">
          <button
            className="btn mini"
            onClick={runParse}
            disabled={!smsText.trim()}
          >
            Parse messages
          </button>
          {parsed && parsed.some((p) => p.include) && (
            <button className="btn mini" onClick={addParsed}>
              Add {parsed.filter((p) => p.include).length} expense
              {parsed.filter((p) => p.include).length > 1 ? 's' : ''}
            </button>
          )}
        </div>
        {parsed && parsed.length === 0 && (
          <p className="muted small">No transactions found in that text.</p>
        )}
        {parsed &&
          parsed.map((p, i) => (
            <label className="row sms-row" key={i}>
              <input
                type="checkbox"
                checked={p.include}
                disabled={p.t.kind === 'credit'}
                onChange={(e) =>
                  setParsed(
                    parsed.map((x, j) =>
                      j === i ? { ...x, include: e.target.checked } : x
                    )
                  )
                }
              />
              <div className="row-main">
                <span
                  className={`chip ${
                    p.t.instrument === 'Credit card'
                      ? 'chip-cc'
                      : p.t.instrument === 'SB account'
                        ? 'chip-sb'
                        : ''
                  }`}
                >
                  {p.t.kind === 'credit'
                    ? 'Credit'
                    : p.t.instrument === 'Unknown'
                      ? 'Card?'
                      : p.t.instrument}
                </span>
                <span className="row-note">
                  {p.t.merchant || p.t.raw}
                  <small className="muted">
                    {' '}
                    {p.t.date}
                    {p.t.bank ? ` · ${p.t.bank}` : ''}
                  </small>
                </span>
              </div>
              <span className="amt">{fmtMoney(p.t.amount, c)}</span>
            </label>
          ))}
      </details>

      <div className="card">
        <h3>
          Total: {fmtMoney(total, c)}{' '}
          <span className="muted">({monthExp.length} entries)</span>
        </h3>
        {catRows.map(([cat, amt], i) => {
          const budget = settings.budgets[cat];
          const over = !!budget && amt > budget;
          const usedPct = budget ? (amt / budget) * 100 : 0;
          const ahead =
            !!budget && !over && usedPct > elapsedPct + 15;
          return (
            <div className="catbar" key={cat}>
              <div className="catbar-head">
                <span>
                  {cat}
                  {over && (
                    <span className="over-badge">over budget</span>
                  )}
                  {ahead && (
                    <span className="over-badge badge-warm">
                      ahead of pace
                    </span>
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
                        ? Math.min(100, usedPct)
                        : (amt / maxCat) * 100
                    }%`,
                    background: over
                      ? 'var(--danger)'
                      : ahead
                        ? 'var(--warn)'
                        : PALETTE[i % PALETTE.length],
                  }}
                />
                {budget && (
                  <span
                    className="pace-tick"
                    style={{ left: `${Math.min(100, elapsedPct)}%` }}
                    title={`Month ${Math.round(elapsedPct)}% elapsed`}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>
            Entries{query && <span className="muted"> — all months</span>}
          </h3>
          {!query && (
            <div className="chart-toggle">
              <button
                className={`ct-btn ${view === 'month' ? 'active' : ''}`}
                onClick={() => setView('month')}
              >
                Month
              </button>
              <button
                className={`ct-btn ${view === '30d' ? 'active' : ''}`}
                onClick={() => setView('30d')}
              >
                30 days
              </button>
              <select
                className={`ct-select ${view === 'last' ? 'active' : ''}`}
                value={view === 'last' ? String(lastN) : 'pick'}
                onChange={(e) => {
                  setLastN(Number(e.target.value));
                  setView('last');
                }}
                aria-label="Show last N transactions"
              >
                <option value="pick" disabled hidden>
                  Last
                </option>
                {[10, 20, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <input
          className="search"
          type="search"
          placeholder="Search note, category or amount…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {shown.length === 0 ? (
          <p className="muted">
            {query
              ? 'No matches.'
              : view === 'month'
                ? 'Nothing logged for this month.'
                : 'Nothing logged.'}
          </p>
        ) : (
          dayGroups.map((g) => (
            <div key={g.date}>
              <div className="day-head">
                <span>{g.date}</span>
                <span className="muted">{fmtMoney(g.total, c)}</span>
              </div>
              {g.items.map((e) => (
                <div
                  className={e.id === dupeId ? 'row row-dupe' : 'row'}
                  id={`exp-${e.id}`}
                  key={e.id}
                >
                  <div className="row-main">
                    <span className="chip">{e.category}</span>
                    <span className="row-note">{e.note || '—'}</span>
                  </div>
                  <span className="amt">{fmtMoney(e.amount, c)}</span>
                  <button
                    className="btn icon"
                    title={
                      e.mood === 'regret'
                        ? 'Regretted — tap for worth it'
                        : e.mood === 'worth'
                          ? 'Worth it — tap to clear'
                          : 'Tag feeling — regret / worth it'
                    }
                    aria-label="Tag expense mood"
                    style={{ opacity: e.mood ? 1 : 0.35 }}
                    onClick={() =>
                      updateExpense(e.id, {
                        mood:
                          e.mood === 'regret'
                            ? 'worth'
                            : e.mood === 'worth'
                              ? undefined
                              : 'regret',
                      })
                    }
                  >
                    {e.mood === 'regret'
                      ? '😤'
                      : e.mood === 'worth'
                        ? '😌'
                        : '😶'}
                  </button>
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
              ))}
            </div>
          ))
        )}
      </div>

      {recurring.filter((r) => r.kind === 'expense').length > 0 && (
        <div className="card">
          <h3>Repeating expenses</h3>
          {recurring
            .filter((r) => r.kind === 'expense')
            .map((r) =>
              recEdit === r.id ? (
                <div className="row" key={r.id} style={{ display: 'block' }}>
                  <div className="topup" style={{ marginTop: 0 }}>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="1"
                      value={recAmt}
                      onChange={(e) => setRecAmt(e.target.value)}
                      placeholder={`Amount (${c})`}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="31"
                      value={recDay}
                      onChange={(e) => setRecDay(e.target.value)}
                      placeholder="Day"
                      style={{ width: 64 }}
                    />
                    <button
                      className="btn"
                      onClick={() => {
                        const amt = parseFloat(recAmt);
                        const day = parseInt(recDay, 10);
                        if (!amt || amt <= 0 || !day || day < 1 || day > 31)
                          return;
                        updateRecurring(r.id, {
                          amount: amt,
                          dayOfMonth: day,
                        });
                        setRecEdit(null);
                      }}
                    >
                      Save
                    </button>
                    <button
                      className="btn secondary"
                      onClick={() => setRecEdit(null)}
                    >
                      Cancel
                    </button>
                  </div>
                  <small className="muted">
                    {r.label} — applies from next month; edit this month's
                    entry directly above.
                  </small>
                </div>
              ) : (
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
                    onClick={() => {
                      setRecEdit(r.id);
                      setRecAmt(String(r.amount));
                      setRecDay(String(r.dayOfMonth));
                    }}
                    aria-label="Edit recurring"
                  >
                    ✎
                  </button>
                  <button
                    className="btn icon"
                    onClick={() => deleteRecurring(r.id)}
                    aria-label="Stop recurring"
                  >
                    ×
                  </button>
                </div>
              )
            )}
        </div>
      )}
    </>
  );
}
