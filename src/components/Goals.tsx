import { useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { SavingsGoal } from '../types';
import { fmtMoney, monthLabel, monthsUntil, todayISO } from '../utils';

function GoalCard({
  goal,
  onEdit,
}: {
  goal: SavingsGoal;
  onEdit: (g: SavingsGoal) => void;
}) {
  const { updateGoal, deleteGoal, settings } = useBudget();
  const c = settings.currency;
  const [topUp, setTopUp] = useState('');
  const pct =
    goal.targetAmount > 0
      ? Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 100))
      : 0;
  const done = goal.savedAmount >= goal.targetAmount;

  const history = goal.history ?? [];
  const opening = goal.savedAmount - history.reduce((a, h) => a + h.amount, 0);

  const add = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(topUp);
    if (!amt || amt <= 0) return;
    updateGoal(goal.id, {
      savedAmount: goal.savedAmount + amt,
      history: [...history, { date: todayISO(), amount: amt }],
    });
    setTopUp('');
  };

  return (
    <div className="card">
      <div className="emi-head">
        <div>
          <strong>{goal.name}</strong>
          <div className="muted">
            {fmtMoney(goal.savedAmount, c)} of {fmtMoney(goal.targetAmount, c)}
            {goal.deadline &&
              ` · by ${monthLabel(goal.deadline.slice(0, 7))}`}
          </div>
        </div>
        <div className="emi-right">
          <span className="badge">{done ? 'Done' : `${pct}%`}</span>
          <button
            className="btn icon"
            onClick={() => onEdit(goal)}
            aria-label="Edit saving"
          >
            ✎
          </button>
          <button
            className="btn icon"
            onClick={() => deleteGoal(goal.id)}
            aria-label="Delete saving"
          >
            ×
          </button>
        </div>
      </div>
      <div className="progress">
        <div
          style={{
            width: `${pct}%`,
            background: done ? 'var(--good)' : 'var(--teal)',
          }}
        />
      </div>
      {!done && goal.deadline && monthsUntil(goal.deadline) > 0 && (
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
            placeholder={`Add savings (${c})`}
            value={topUp}
            onChange={(e) => setTopUp(e.target.value)}
          />
          <button className="btn secondary" type="submit">
            Add
          </button>
        </form>
      )}
      {(history.length > 0 || opening > 0) && (
        <details className="ledger">
          <summary>Ledger ({history.length + (opening > 0 ? 1 : 0)} entries)</summary>
          {opening > 0 && (
            <div className="row">
              <div className="row-main">
                <span className="row-note">Earlier savings</span>
              </div>
              <span className="amt">{fmtMoney(opening, c)}</span>
            </div>
          )}
          {[...history]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((h, i) => (
              <div className="row" key={i}>
                <div className="row-main">
                  <span className="row-note">
                    <small className="muted">{h.date}</small>
                  </span>
                </div>
                <span className="amt">+{fmtMoney(h.amount, c)}</span>
              </div>
            ))}
        </details>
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preset, setPreset] = useState(GOAL_PRESETS[0]);
  const [custom, setCustom] = useState('');
  const name = preset === 'custom' ? custom : preset;
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [deadline, setDeadline] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setPreset(GOAL_PRESETS[0]);
    setCustom('');
    setTarget('');
    setSaved('');
    setDeadline('');
  };

  const startEdit = (g: SavingsGoal) => {
    setEditingId(g.id);
    if (GOAL_PRESETS.includes(g.name)) {
      setPreset(g.name);
      setCustom('');
    } else {
      setPreset('custom');
      setCustom(g.name);
    }
    setTarget(String(g.targetAmount));
    setSaved(String(g.savedAmount));
    setDeadline(g.deadline ?? '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const t = parseFloat(target);
    if (!name.trim() || !t || t <= 0) return;
    const fields = {
      name: name.trim(),
      targetAmount: t,
      savedAmount: parseFloat(saved) || 0,
      deadline: deadline || undefined,
    };
    if (editingId) updateGoal(editingId, fields);
    else addGoal(fields);
    resetForm();
  };

  return (
    <>
      <h2 className="page-title">Savings</h2>

      <div className="card">
        <h3>{editingId ? 'Edit saving' : 'Add saving'}</h3>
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
              placeholder={`Target amount (${c})`}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              required
            />
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              placeholder="Already saved"
              value={saved}
              onChange={(e) => setSaved(e.target.value)}
            />
          </div>
          <label className="field">
            <span className="field-label">Deadline (optional)</span>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
          <div className="btn-row">
            <button className="btn" type="submit">
              {editingId ? 'Update saving' : 'Add saving'}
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

      {goals.length === 0 && (
        <p className="muted center">
          No savings yet — set how much you want to save.
        </p>
      )}
      {goals.map((g) => (
        <GoalCard key={g.id} goal={g} onEdit={startEdit} />
      ))}
    </>
  );
}
