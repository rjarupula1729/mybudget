import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { SavingsGoal } from '../types';
import {
  fmtMoney,
  monthLabel,
  monthsUntil,
  todayISO,
} from '../utils';

function SavingCard({
  goal,
  ids,
  onEdit,
}: {
  goal: SavingsGoal;
  ids: string[];
  onEdit: (g: SavingsGoal) => void;
}) {
  const { updateGoal, deleteGoal, settings } = useBudget();
  const c = settings.currency;
  const [topUp, setTopUp] = useState('');
  const [topNote, setTopNote] = useState('');
  const hasTarget = goal.targetAmount > 0;
  const pct = hasTarget
    ? Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 100))
    : 0;
  const done = hasTarget && goal.savedAmount >= goal.targetAmount;

  const history = goal.history ?? [];
  const lastEntry = history[history.length - 1];

  const add = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(topUp);
    if (!amt || amt <= 0) return;
    updateGoal(goal.id, {
      savedAmount: goal.savedAmount + amt,
      history: [
        ...history,
        { date: todayISO(), amount: amt, note: topNote.trim() || undefined },
      ],
    });
    setTopUp('');
    setTopNote('');
  };

  return (
    <div
      className="card"
      id={`goal-${goal.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
    >
      <div className="emi-head">
        <div>
          <strong>{goal.name}</strong>
          {goal.account && <span className="bank-tag">{goal.account}</span>}
          <div className="muted">
            {fmtMoney(goal.savedAmount, c)} saved
            {hasTarget && ` of ${fmtMoney(goal.targetAmount, c)}`}
            {goal.deadline &&
              ` · by ${monthLabel(goal.deadline.slice(0, 7))}`}
            {lastEntry?.note && (
              <span className="small">
                {' '}
                · last +{fmtMoney(lastEntry.amount, c)} {lastEntry.note}
              </span>
            )}
          </div>
        </div>
        <div className="emi-right">
          {hasTarget && (
            <span className="badge">
              {done ? 'Done 🎉' : `${pct}%`}
            </span>
          )}
          {history.length > 0 && (
            <button
              className="btn icon"
              onClick={() =>
                import('../report').then((r) => r.goalLedgerPdf(goal, c))
              }
              aria-label="Download contribution ledger"
            >
              ⇩
            </button>
          )}
          <button
            className="btn icon"
            onClick={() => onEdit(goal)}
            aria-label="Edit saving"
          >
            ✎
          </button>
          <button
            className="btn icon"
            onClick={() => ids.forEach((id) => deleteGoal(id))}
            aria-label="Delete saving"
          >
            ×
          </button>
        </div>
      </div>
      {hasTarget && (
        <div className="progress">
          <div
            style={{
              width: `${pct}%`,
              background: done ? 'var(--good)' : 'var(--teal)',
            }}
          />
        </div>
      )}
      {done && (
        <div className="muted small">
          🎉 Target reached — start your next goal below to keep it
          rolling.
        </div>
      )}
      {!done && hasTarget && goal.deadline && monthsUntil(goal.deadline) > 0 && (
        <div className="muted small">
          Needs{' '}
          {fmtMoney(
            (goal.targetAmount - goal.savedAmount) /
              monthsUntil(goal.deadline),
            c
          )}
          /month
        </div>
      )}
      {!done && (
        <form className="topup" onSubmit={add}>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder={`Add amount (${c})`}
            value={topUp}
            onChange={(e) => setTopUp(e.target.value)}
          />
          <input
            type="text"
            placeholder="Remarks"
            value={topNote}
            onChange={(e) => setTopNote(e.target.value)}
          />
          <button className="btn mini" type="submit">
            Add
          </button>
        </form>
      )}
    </div>
  );
}

const GOAL_PRESETS = [
  'Emergency Fund',
  'Savings',
  'Vacation / Travel',
  'Vehicle',
  'Home / Down Payment',
  'Education',
  'Gadgets',
  'Wedding',
  'Retirement',
];

export default function Goals() {
  const { goals, addGoal, updateGoal, settings } = useBudget();
  const c = settings.currency;
  const allocated = goals.reduce((a, g) => a + g.savedAmount, 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [preset, setPreset] = useState(GOAL_PRESETS[0]);
  const [custom, setCustom] = useState('');
  const name = preset === 'custom' ? custom : preset;
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [account, setAccount] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setAddOpen(false);
    setPreset(GOAL_PRESETS[0]);
    setCustom('');
    setTarget('');
    setDeadline('');
    setAccount('');
  };

  const startEdit = (g: SavingsGoal) => {
    setEditingId(g.id);
    setAddOpen(true);
    if (GOAL_PRESETS.includes(g.name)) {
      setPreset(g.name);
      setCustom('');
    } else {
      setPreset('custom');
      setCustom(g.name);
    }
    setTarget(String(g.targetAmount || ''));
    setDeadline(g.deadline ?? '');
    setAccount(g.account ?? '');
    document
      .querySelector('main')
      ?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const t = parseFloat(target) || 0;
    if (!name.trim()) return;
    if (editingId) {
      updateGoal(editingId, {
        name: name.trim(),
        targetAmount: t,
        deadline: deadline || undefined,
        account: account.trim() || undefined,
      });
      resetForm();
      return;
    }
    // this page fixes targets — amounts only accumulate via card top-ups / Home
    const ex = goals.find(
      (g) => g.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (ex) {
      updateGoal(ex.id, {
        targetAmount: t > 0 ? t : ex.targetAmount,
        deadline: deadline || ex.deadline,
        account: account.trim() || ex.account,
      });
    } else {
      addGoal({
        name: name.trim(),
        targetAmount: t,
        savedAmount: 0,
        deadline: deadline || undefined,
        account: account.trim() || undefined,
        history: [],
      });
    }
    resetForm();
  };

  return (
    <>
      <h2 className="page-title">Savings</h2>

      <div className="card stat">
        <span className="stat-label">Banked savings</span>
        <span className="stat-value">
          {fmtMoney(allocated, c)}
          <small className="stat-sub">
            {goals.length} goal{goals.length === 1 ? '' : 's'}
          </small>
        </span>
      </div>

      <div className="btn-row">
        <button className="btn mini" onClick={() => setAddOpen((o) => !o)}>
          {addOpen ? '− New fund' : '+ New fund'}
        </button>
      </div>

      {addOpen && (
        <details
          className="card collapse"
          open
          onToggle={(e) => setAddOpen(e.currentTarget.open)}
        >
          <summary>
            <h3>{editingId ? 'Edit saving' : 'New fund'}</h3>
          </summary>
        <form className="form" onSubmit={submit}>
          <select value={preset} onChange={(e) => setPreset(e.target.value)}>
            {GOAL_PRESETS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
          {preset === 'custom' && (
            <input
              type="text"
              placeholder="Saving name"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              required
            />
          )}
          <div className="form-row">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              placeholder={`Target amount (${c}) — optional`}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
            <input
              type="text"
              placeholder="Parked in (e.g. ICICI, SBI) — optional"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            />
          </div>
          {parseFloat(target) > 0 && (
            <label className="field">
              <span className="field-label">Deadline (optional)</span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
          )}
          <div className="btn-row">
            <button className="btn mini" type="submit">
              {editingId ? 'Update saving' : 'Set target'}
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

      {goals.length === 0 && (
        <p className="muted center">
          No savings yet — set how much you want to save.
        </p>
      )}
      {[...goals
        .reduce((map, g) => {
          const key = g.name.trim().toLowerCase();
          const ex = map.get(key);
          if (!ex) map.set(key, { goal: { ...g }, ids: [g.id] });
          else {
            ex.goal.savedAmount += g.savedAmount;
            if ((g.targetAmount ?? 0) > (ex.goal.targetAmount ?? 0))
              ex.goal.targetAmount = g.targetAmount;
            if (!ex.goal.deadline && g.deadline) ex.goal.deadline = g.deadline;
            if (!ex.goal.account && g.account) ex.goal.account = g.account;
            ex.goal.history = [
              ...(ex.goal.history ?? []),
              ...(g.history ?? []),
            ];
            ex.ids.push(g.id);
          }
          return map;
        }, new Map<string, { goal: SavingsGoal; ids: string[] }>())
        .values()].map(({ goal, ids }) => (
        <SavingCard key={ids[0]} goal={goal} ids={ids} onEdit={startEdit} />
      ))}
    </>
  );
}
