import { useRef, useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Emi } from '../types';
import Borrowed from './Borrowed';
import Lends from './Lends';
import ProofView from './ProofView';

export type EmiSect = 'emi' | 'borrow' | 'lent';
import {
  currentMonthKey,
  dayOrdinal,
  daysInMonth,
  fmtMoney,
  readImageFile,
  monthKey,
  monthLabel,
  monthsBetween,
  monthsUntil,
  ordinalNum,
  todayISO,
} from '../utils';

const isActive = (e: Emi) => !e.endDate || monthsUntil(e.endDate) > 0;

export default function Emis({
  sect,
  onSect,
}: {
  sect: EmiSect;
  onSect: (s: EmiSect) => void;
}) {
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
  const [addOpen, setAddOpen] = useState(true);
  const [proofFor, setProofFor] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; src: string } | null>(
    null
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const onProofFile = async (f: File | undefined) => {
    if (!f || !proofFor) return;
    try {
      const url = await readImageFile(f);
      updateEmi(proofFor, { proof: url });
    } catch {
      alert('Could not read that image.');
    }
    setProofFor(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const curM = currentMonthKey();
  const todayDay = Number(todayISO().slice(8, 10));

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
    setAddOpen(false);
  };

  const startEdit = (e: Emi) => {
    setAddOpen(true);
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
      <h2 className="page-title">Loans & dues</h2>

      <div className="emi-tabs">
        {(
          [
            ['emi', 'EMIs'],
            ['borrow', 'Borrow'],
            ['lent', 'Lent'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={`ct-btn${sect === id ? ' active' : ''}`}
            onClick={() => onSect(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {sect === 'emi' && (
        <>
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

      <details
        className="card collapse"
        open={addOpen}
        onToggle={(e) => setAddOpen(e.currentTarget.open)}
      >
        <summary>
          <h3>{editingId ? 'Edit EMI' : 'Add EMI'}</h3>
        </summary>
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
            <button className="btn mini" type="submit">
              {editingId ? 'Update EMI' : 'Add EMI'}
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

      {active.length === 0 && finished.length === 0 && (
        <p className="muted center">No EMIs added yet.</p>
      )}

      {active.map((e) => {
        const left = e.endDate ? monthsUntil(e.endDate) : 0;
        const dueDay = Math.min(
          new Date(e.date + 'T00:00:00').getDate(),
          daysInMonth(curM)
        );
        const isPaid = !!e.paidMonths?.includes(curM);
        const isDue = todayDay >= dueDay;
        const togglePaid = () =>
          updateEmi(e.id, {
            paidMonths: isPaid
              ? (e.paidMonths ?? []).filter((m) => m !== curM)
              : [...(e.paidMonths ?? []), curM],
          });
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
          <div className="card" key={e.id} id={`emi-${e.id}`}>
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
                <button
                  className={`btn mini paid-pill${isPaid ? ' ok' : ''}`}
                  title={`Tap to ${isPaid ? 'unmark' : 'mark'} paid for ${monthLabel(curM)}`}
                  onClick={togglePaid}
                >
                  {isPaid
                    ? 'Paid ✓'
                    : isDue
                      ? 'Mark paid'
                      : `Due ${ordinalNum(dueDay)}`}
                </button>
                <span className={`badge${isPaid ? ' badge-paid' : ''}`}>
                  {e.endDate
                    ? `${
                        monthsBetween(e.date, e.endDate) -
                        Math.max(left - (isPaid ? 1 : 0), 0)
                      } paid · ${Math.max(left - (isPaid ? 1 : 0), 0)} left`
                    : isPaid
                      ? 'Paid'
                      : 'Ongoing'}
                </span>
                <button
                  className="btn icon"
                  onClick={() => {
                    setProofFor(e.id);
                    fileRef.current?.click();
                  }}
                  aria-label="Upload proof image"
                  title="Upload proof"
                >
                  📎
                </button>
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
            {e.proof && (
              <img
                className="proof-thumb"
                src={e.proof}
                alt="Proof"
                onClick={() => setPreview({ id: e.id, src: e.proof! })}
              />
            )}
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
      )}

      {sect === 'borrow' && <Borrowed />}
      {sect === 'lent' && <Lends />}

      <input
        type="file"
        accept="image/*"
        ref={fileRef}
        style={{ display: 'none' }}
        onChange={(ev) => onProofFile(ev.target.files?.[0])}
      />
      {preview && (
        <ProofView
          src={preview.src}
          onClose={() => setPreview(null)}
          onRemove={() => {
            updateEmi(preview.id, { proof: undefined });
            setPreview(null);
          }}
        />
      )}
    </>
  );
}
