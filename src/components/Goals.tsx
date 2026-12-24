import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useBudget } from '../store';
import type { SavingsGoal } from '../types';
import DropSelect from './DropSelect';
import {
  currentMonthKey,
  fmtMoney,
  monthKey,
  monthLabel,
  monthShort,
  monthsUntil,
  shiftMonth,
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
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [breaking, setBreaking] = useState(false);
  const [brkAmt, setBrkAmt] = useState('');
  const [brkReason, setBrkReason] = useState('');
  const hasTarget = goal.targetAmount > 0;
  const pct = hasTarget
    ? Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 100))
    : 0;
  const done = hasTarget && goal.savedAmount >= goal.targetAmount;

  const history = goal.history ?? [];
  const lastEntry = history[history.length - 1];
  const lastBreak = goal.lockBreaks?.[goal.lockBreaks.length - 1];
  // months to claw back what was pulled out, at the required pace
  const needPerMonth =
    hasTarget && goal.deadline && monthsUntil(goal.deadline) > 0
      ? (goal.targetAmount - goal.savedAmount) /
        monthsUntil(goal.deadline)
      : 0;
  const recoverMo =
    lastBreak && lastBreak.amount > 0 && needPerMonth > 0
      ? Math.ceil(lastBreak.amount / needPerMonth)
      : 0;
  // completion ETA — last 3 months' average contribution pace
  const pace3 = (() => {
    let s = 0;
    for (let i = 0; i < 3; i++) {
      const k = shiftMonth(currentMonthKey(), -i);
      s += history
        .filter((h) => monthKey(h.date) === k)
        .reduce((a, h) => a + h.amount, 0);
    }
    return s / 3;
  })();
  const eta =
    hasTarget && goal.savedAmount < goal.targetAmount && pace3 > 0
      ? shiftMonth(
          currentMonthKey(),
          Math.ceil((goal.targetAmount - goal.savedAmount) / pace3)
        )
      : null;

  const breakLock = () => {
    const amt = Math.min(
      Math.max(parseFloat(brkAmt) || 0, 0),
      goal.savedAmount
    );
    updateGoal(goal.id, {
      lockedUntil: undefined,
      lockBrokenAt: todayISO(),
      lockBreaks: [
        ...(goal.lockBreaks ?? []),
        {
          date: todayISO(),
          amount: amt,
          reason: brkReason.trim() || '—',
        },
      ],
      savedAmount: goal.savedAmount - amt,
      history:
        amt > 0
          ? [
              ...history,
              {
                date: todayISO(),
                amount: -amt,
                note: `Lock break${
                  brkReason.trim() ? ` — ${brkReason.trim()}` : ''
                }`,
              },
            ]
          : history,
    });
    setBreaking(false);
    setBrkAmt('');
    setBrkReason('');
  };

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
    setAddOpen(false);
  };

  return (
    <div
      className="card"
      id={`goal-${goal.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
    >
      <div
        className="emi-head"
        style={{ cursor: 'pointer' }}
        onClick={() => setExpanded((e) => !e)}
      >
        <div>
          <strong>{goal.name}</strong>
          {goal.account && <span className="bank-tag">{goal.account}</span>}
          <div className="muted">
            {fmtMoney(goal.savedAmount, c)} saved
            {hasTarget && ` of ${fmtMoney(goal.targetAmount, c)}`}
            {goal.deadline &&
              ` · by ${monthLabel(goal.deadline.slice(0, 7))}`}
            {goal.lockedUntil && ` · 🔒 till ${goal.lockedUntil}`}
            {!goal.lockedUntil && lastBreak && (
              <span className="small" style={{ color: 'var(--warn)' }}>
                {' '}
                · broke lock {lastBreak.date}
                {lastBreak.reason !== '—' && ` — ${lastBreak.reason}`}
                {lastBreak.amount > 0 &&
                  ` · −${fmtMoney(lastBreak.amount, c)}`}
                {recoverMo > 0 && ` · ~${recoverMo}mo to recover`}
              </span>
            )}
            {!goal.lockedUntil && !lastBreak && goal.lockBrokenAt && (
              <span className="small" style={{ color: 'var(--warn)' }}>
                {' '}
                · broke lock {goal.lockBrokenAt}
              </span>
            )}
            {lastEntry?.note && (
              <span className="small">
                {' '}
                · last {lastEntry.amount >= 0 ? '+' : '−'}
                {fmtMoney(Math.abs(lastEntry.amount), c)} {lastEntry.note}
              </span>
            )}
          </div>
        </div>
        <div
          className="emi-right"
          onClick={(e) => e.stopPropagation()}
        >
          {hasTarget && (
            <span className="badge">
              {done ? 'Done 🎉' : `${pct}%`}
            </span>
          )}
          {expanded && history.length > 0 && (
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
          {expanded && !done && goal.deadline && (
            <button
              className="btn icon"
              title={
                goal.lockedUntil
                  ? `Locked till ${goal.lockedUntil} — break early`
                  : `Lock till ${goal.deadline} — a commitment`
              }
              aria-label="Toggle savings lock"
              onClick={() => {
                if (goal.lockedUntil) {
                  setBreaking(true); // ask why + how much came out
                } else {
                  updateGoal(goal.id, {
                    lockedUntil: goal.deadline,
                    lockBrokenAt: undefined,
                  });
                }
              }}
            >
              {goal.lockedUntil ? '🔒' : '🔓'}
            </button>
          )}
          {expanded && (
            <>
              <button
                className="btn icon"
                onClick={() => {
                  // locked goal → editing means breaking the lock first
                  if (goal.lockedUntil) {
                    if (
                      !window.confirm(
                        `${goal.name} is locked till ${goal.lockedUntil}. ` +
                          `Editing it breaks the lock — continue?`
                      )
                    )
                      return;
                    updateGoal(goal.id, {
                      lockedUntil: undefined,
                      lockBrokenAt: todayISO(),
                    });
                  }
                  onEdit(goal);
                }}
                aria-label="Edit saving"
              >
                ✎
              </button>
              <button
                className="btn icon"
                onClick={() => {
                  if (
                    goal.lockedUntil &&
                    !window.confirm(
                      `${goal.name} is locked till ${goal.lockedUntil}. ` +
                        `Deleting it breaks the lock — continue?`
                    )
                  )
                    return;
                  ids.forEach((id) => deleteGoal(id));
                }}
                aria-label="Delete saving"
              >
                ×
              </button>
            </>
          )}
          <span
            className="muted"
            style={{ fontSize: 10, alignSelf: 'center' }}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((x) => !x);
            }}
          >
            {expanded ? '▴' : '▾'}
          </span>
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
      {expanded && done && (
        <div className="muted small">
          🎉 Target reached — start your next goal below to keep it
          rolling.
        </div>
      )}
      {expanded &&
        !done &&
        hasTarget &&
        goal.deadline &&
        monthsUntil(goal.deadline) > 0 && (
          <div className="muted small">
            Needs{' '}
            {fmtMoney(
              (goal.targetAmount - goal.savedAmount) /
                monthsUntil(goal.deadline),
              c
            )}
            /month
            {eta &&
              ` · on pace → ~${monthShort(eta)}${eta.slice(0, 4) !== currentMonthKey().slice(0, 4) ? ` ${eta.slice(0, 4)}` : ''}`}
          </div>
        )}
      {expanded && !done && hasTarget && !goal.deadline && eta && (
        <div className="muted small">
          At recent pace → ~
          {monthShort(eta)}
          {eta.slice(0, 4) !== currentMonthKey().slice(0, 4)
            ? ` ${eta.slice(0, 4)}`
            : ''}
        </div>
      )}
      {expanded && !done && !addOpen && !breaking && (
        <button
          className="btn mini"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setAddOpen(true)}
        >
          + Add amount
        </button>
      )}
      {expanded && !done && addOpen && (
        <form className="topup" onSubmit={add}>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder={`Add amount (${c})`}
            value={topUp}
            onChange={(e) => setTopUp(e.target.value)}
            autoFocus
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
          <button
            type="button"
            className="btn icon"
            aria-label="Close"
            onClick={() => setAddOpen(false)}
          >
            ×
          </button>
        </form>
      )}
      {expanded && breaking && (
        <div className="topup" style={{ marginTop: 6 }}>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder={`Took out (${c}) — optional`}
            aria-label="Amount withdrawn"
            value={brkAmt}
            onChange={(e) => setBrkAmt(e.target.value)}
            style={{ flex: '0 0 auto', width: '15ch' }}
          />
          <input
            type="text"
            placeholder="Why? (e.g. medical emergency)"
            aria-label="Break reason"
            value={brkReason}
            onChange={(e) => setBrkReason(e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button className="btn mini" onClick={breakLock}>
            Break
          </button>
          <button
            className="btn secondary mini"
            onClick={() => {
              setBreaking(false);
              setBrkAmt('');
              setBrkReason('');
            }}
          >
            Cancel
          </button>
        </div>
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
  };

  const formRef = useRef<HTMLDetailsElement>(null);
  // bring the just-opened form into view after React commits it
  useEffect(() => {
    if (addOpen)
      formRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
  }, [addOpen, editingId]);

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
          ref={formRef}
          className="card collapse"
          open
          onToggle={(e) => setAddOpen(e.currentTarget.open)}
        >
          <summary>
            <h3>{editingId ? 'Edit saving' : 'New fund'}</h3>
          </summary>
        <form className="form" onSubmit={submit}>
          <DropSelect
            value={preset}
            onChange={setPreset}
            options={[
              ...GOAL_PRESETS,
              { value: 'custom', label: 'Custom…' },
            ]}
            ariaLabel="Goal name"
          />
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
