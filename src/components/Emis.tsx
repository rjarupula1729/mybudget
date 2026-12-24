import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Emi } from '../types';
import Borrowed from './Borrowed';
import Lends from './Lends';
import ProofView from './ProofView';
import { shareDueImage } from '../shareCard';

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
  monthShort,
  monthsUntil,
  ordinalNum,
  shiftMonth,
  todayISO,
  waCard,
} from '../utils';

const isActive = (e: Emi) => !e.endDate || monthsUntil(e.endDate) > 0;

export default function Emis({
  sect,
  onSect,
  focusPerson,
}: {
  sect: EmiSect;
  onSect: (s: EmiSect) => void;
  focusPerson?: { person: string; n: number } | null;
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
  const [addOpen, setAddOpen] = useState(false);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [prepay, setPrepay] = useState<Record<string, string>>({});
  const [sectReset, setSectReset] = useState(0);
  const [markFor, setMarkFor] = useState<string | null>(null);
  const [markMode, setMarkMode] = useState<'cash' | 'online' | null>(
    null
  );
  const [markProof, setMarkProof] = useState<string | null>(null);
  const [markNote, setMarkNote] = useState('');
  const [proofDest, setProofDest] = useState<'record' | 'mark'>(
    'record'
  );
  const [proofFor, setProofFor] = useState<{
    id: string;
    month?: string;
  } | null>(null);
  const [preview, setPreview] = useState<{
    src: string;
    emiId?: string;
    month?: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onProofFile = async (f: File | undefined) => {
    if (!f || !proofFor) return;
    try {
      const url = await readImageFile(f);
      if (proofDest === 'mark') {
        setMarkProof(url);
      } else if (proofFor.month) {
        const e = emis.find((x) => x.id === proofFor.id);
        if (e)
          updateEmi(proofFor.id, {
            paidDetails: {
              ...e.paidDetails,
              [proofFor.month]: {
                ...e.paidDetails?.[proofFor.month],
                proof: url,
              },
            },
          });
      } else {
        updateEmi(proofFor.id, { proof: url });
      }
    } catch {
      alert('Could not read that image.');
    }
    setProofFor(null);
    setProofDest('record');
    if (fileRef.current) fileRef.current.value = '';
  };

  const curM = currentMonthKey();
  const todayDay = Number(todayISO().slice(8, 10));
  const started = (e: Emi) => monthKey(e.date) <= curM;
  const paidNow = (e: Emi) => !!e.paidMonths?.includes(curM);
  // what-if: how many installments an extra payment wipes out
  const prepayText = (e: Emi, remaining: number) => {
    const extra = parseFloat(prepay[e.id] ?? '');
    if (!extra || extra <= 0) return 'what-if: prepay knocks off EMIs';
    const inst = extra / e.amount;
    if (inst < 1) return `≈ ${Math.round(inst * 100)}% of one EMI`;
    const k = Math.floor(inst);
    const finish =
      e.endDate && remaining > 0
        ? ` · ends ~${monthShort(shiftMonth(e.endDate, -Math.min(k, remaining)))}`
        : '';
    return `≈ ${inst % 1 ? inst.toFixed(1) : k} installment${k === 1 ? '' : 's'}${finish}`;
  };
  // installments left — monthsUntil counts the current month too, so for
  // a future start it can exceed tenure; clamp to monthsBetween
  const emiLen = (e: Emi) =>
    e.endDate ? monthsBetween(e.date, e.endDate) : 0;
  const emiLeft = (e: Emi) =>
    e.endDate ? Math.min(monthsUntil(e.endDate), emiLen(e)) : 0;
  const emiRemain = (e: Emi) =>
    Math.max(emiLeft(e) - (paidNow(e) ? 1 : 0), 0);

  const active = emis.filter(isActive);
  const finished = emis.filter((e) => !isActive(e));
  const monthlyTotal = active
    .filter(started)
    .reduce((a, e) => a + e.amount, 0);
  const remainingTotal = active.reduce(
    (a, e) => a + e.amount * emiRemain(e),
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

  // fab/HW back: preview → mark-paid flow → edit form → page
  useEffect(() => {
    const h = (e: Event) => {
      if (preview) setPreview(null);
      else if (markFor) {
        setMarkFor(null);
        setMarkMode(null);
        setMarkProof(null);
        setMarkNote('');
      } else if (editingId) resetForm();
      else return;
      e.preventDefault();
    };
    window.addEventListener('mb:page-back', h);
    return () => window.removeEventListener('mb:page-back', h);
  }, [preview, markFor, editingId]);

  const startEdit = (e: Emi) => {
    setAddOpen(true);
    setEditingId(e.id);
    setName(e.name);
    setAmount(String(e.amount));
    setDate(e.date);
    setEndDate(e.endDate ?? '');
    document
      .querySelector('main')
      ?.scrollTo({ top: 0, behavior: 'smooth' });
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

  const submitMark = (e: Emi) => {
    updateEmi(e.id, {
      paidMonths: [...(e.paidMonths ?? []), curM],
      paidDetails: {
        ...e.paidDetails,
        [curM]: {
          mode: markMode ?? undefined,
          proof:
            markMode === 'online' ? (markProof ?? undefined) : undefined,
          note:
            markMode === 'cash'
              ? markNote.trim() || 'confirmed'
              : undefined,
        },
      },
    });
    setMarkFor(null);
    setMarkMode(null);
    setMarkProof(null);
    setMarkNote('');
  };

  const unmarkPaid = (e: Emi) => {
    const pd = { ...e.paidDetails };
    delete pd[curM];
    updateEmi(e.id, {
      paidMonths: (e.paidMonths ?? []).filter((m) => m !== curM),
      paidDetails: pd,
    });
  };

  const shareRecord = (e: Emi) => {
    const paid = (e.paidMonths ?? []).length;
    const title = `EMI — ${e.name.toUpperCase()}`;
    const rows: [string, string][] = [
      ['Monthly', fmtMoney(e.amount, c)],
      ['Since', e.date],
      ['Ends', e.endDate ?? 'ongoing'],
      ...[...(e.paidMonths ?? [])].sort().map(
        (m): [string, string] => [
          ` ${monthLabel(m)}${e.paidDetails?.[m]?.mode ? ` · ${e.paidDetails[m]!.mode}` : ''}`,
          fmtMoney(e.amount, c),
        ]
      ),
    ];
    const total: [string, string] = [
      'PAID',
      `${fmtMoney(e.amount * paid, c)} (${paid} mo)`,
    ];
    const note = `${paid} installment${paid === 1 ? '' : 's'} paid.`;
    shareDueImage(
      {
        title,
        rows,
        total,
        note,
        fileName: `emi-${e.name.replace(/\s+/g, '-').toLowerCase()}.png`,
      },
      waCard(title, rows, total, note)
    );
  };

  return (
    <>
      <h2 className="page-title">Ledger</h2>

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
            onClick={() => {
              if (sect === id) {
                // re-tapping the active tab backs out of a person detail
                if (id !== 'emi') setSectReset((n) => n + 1);
              } else onSect(id);
            }}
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

      <div className="btn-row">
        <button
          className="btn mini"
          onClick={() => setAddOpen((o) => !o)}
        >
          {addOpen ? '− Add EMI' : '+ Add EMI'}
        </button>
      </div>

      {addOpen && (
      <details
        className="card collapse"
        open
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

      {active.length === 0 && finished.length === 0 && (
        <p className="muted center">No EMIs added yet.</p>
      )}

      {active.map((e) => {
        const upcoming = !started(e);
        const remaining = emiRemain(e);
        const paidN = emiLen(e) - remaining;
        const dueDay = Math.min(
          new Date(e.date + 'T00:00:00').getDate(),
          daysInMonth(curM)
        );
        const isPaid = paidNow(e);
        // open the mark flow a day ahead of the debit day
        const isDue = todayDay >= dueDay - 1;
        const paidHist = [...(e.paidMonths ?? [])].sort().reverse();
        const paidPct = e.endDate
          ? Math.min(100, Math.round((paidN / emiLen(e)) * 100))
          : null;
        const exp = !!openIds[e.id];
        return (
          <div className="card" key={e.id} id={`emi-${e.id}`}>
            <div
              className="emi-head"
              style={{ cursor: 'pointer' }}
              onClick={() =>
                setOpenIds((s) => ({ ...s, [e.id]: !s[e.id] }))
              }
            >
              <div>
                <strong>{e.name}</strong>
                <div className="muted">
                  {fmtMoney(e.amount, c)}/mo · on the {dayOrdinal(e.date)}
                  {e.endDate
                    ? ` · ends ${monthLabel(e.endDate.slice(0, 7))}`
                    : ' · no end date'}
                </div>
              </div>
              <div
                className="emi-right"
                onClick={(ev) => ev.stopPropagation()}
              >
                <button
                  className={`btn mini paid-pill${isPaid ? ' ok' : ''}`}
                  title={
                    upcoming
                      ? `First debit ${monthLabel(monthKey(e.date))}`
                      : `Tap to ${isPaid ? 'unmark' : 'mark'} paid for ${monthLabel(curM)}`
                  }
                  disabled={upcoming || (!isPaid && !isDue)}
                  onClick={() => {
                    if (isPaid) unmarkPaid(e);
                    else {
                      setMarkFor(e.id);
                      // expand so the payment-mode picker is visible
                      setOpenIds((s) => ({ ...s, [e.id]: true }));
                    }
                  }}
                >
                  {upcoming
                    ? `Starts ${monthShort(monthKey(e.date))}`
                    : isPaid
                      ? 'Paid ✓'
                      : isDue
                        ? 'Mark paid'
                        : `Due ${ordinalNum(dueDay)}`}
                </button>
                <span className={`badge${isPaid ? ' badge-paid' : ''}`}>
                  {e.endDate
                    ? `${paidN} paid · ${remaining} left`
                    : isPaid
                      ? 'Paid'
                      : 'Ongoing'}
                </span>
                {exp && (
                  <>
                <button
                  className="btn icon"
                  onClick={() => {
                    setProofDest('record');
                    setProofFor({ id: e.id });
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
                  </>
                )}
                <span
                  className="muted"
                  style={{ fontSize: 10, alignSelf: 'center' }}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setOpenIds((s) => ({ ...s, [e.id]: !s[e.id] }));
                  }}
                >
                  {exp ? '▴' : '▾'}
                </span>
              </div>
            </div>
            {exp && e.proof && (
              <img
                className="proof-thumb"
                src={e.proof}
                alt="Proof"
                onClick={() =>
                  setPreview({ emiId: e.id, src: e.proof! })
                }
              />
            )}
            {paidPct !== null && (
              <>
                <div className="progress">
                  <div style={{ width: `${paidPct}%` }} />
                </div>
                <div className="muted small">
                  {paidPct}% paid · {fmtMoney(e.amount * remaining, c)}{' '}
                  remaining
                </div>
              </>
            )}
            {exp && markFor === e.id &&
              (markMode === null ? (
                <div className="btn-row">
                  <span className="muted small">Paid via?</span>
                  <button
                    className="btn mini"
                    onClick={() => setMarkMode('cash')}
                  >
                    💵 Cash
                  </button>
                  <button
                    className="btn mini"
                    onClick={() => setMarkMode('online')}
                  >
                    📱 Online
                  </button>
                  <button
                    className="btn mini"
                    onClick={() => setMarkFor(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="topup">
                  <button className="btn" onClick={() => submitMark(e)}>
                    Save
                  </button>
                  <button
                    className="btn secondary"
                    onClick={() => {
                      setMarkFor(null);
                      setMarkMode(null);
                      setMarkProof(null);
                      setMarkNote('');
                    }}
                  >
                    Cancel
                  </button>
                  {markMode === 'online' && (
                    <>
                      <button
                        className="btn mini"
                        onClick={() => {
                          setProofDest('mark');
                          setProofFor({ id: e.id });
                          fileRef.current?.click();
                        }}
                        title="Attach payment proof"
                      >
                        {markProof ? '✓ proof' : '📎 proof'}
                      </button>
                      {markProof && (
                        <img
                          className="proof-thumb"
                          src={markProof}
                          alt="Proof"
                          onClick={() =>
                            setPreview({ src: markProof })
                          }
                        />
                      )}
                    </>
                  )}
                  {markMode === 'cash' && (
                    <input
                      type="text"
                      placeholder="Confirm note (e.g. hand-to-hand)"
                      value={markNote}
                      onChange={(ev) => setMarkNote(ev.target.value)}
                    />
                  )}
                </div>
              ))}
            {exp && paidHist.length > 0 && (
              <details>
                <summary
                  className="muted small"
                  style={{ cursor: 'pointer', listStyle: 'none' }}
                >
                  {paidHist.length} payment
                  {paidHist.length === 1 ? '' : 's'} marked ▾
                </summary>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {paidHist.map((m) => {
                    const d = e.paidDetails?.[m];
                    return (
                      <div key={m} style={{ marginTop: 2 }}>
                        {monthLabel(m)} · {fmtMoney(e.amount, c)}
                        {d?.mode ? ` · ${d.mode}` : ''}
                        {d?.note ? ` · ${d.note}` : ''}
                        {d?.proof ? (
                          <img
                            className="proof-thumb"
                            style={{
                              width: 34,
                              height: 34,
                              verticalAlign: 'middle',
                              marginLeft: 6,
                              marginTop: 0,
                            }}
                            src={d.proof}
                            alt="Proof"
                            onClick={() =>
                              setPreview({
                                emiId: e.id,
                                month: m,
                                src: d.proof!,
                              })
                            }
                          />
                        ) : (
                          <button
                            className="btn icon"
                            aria-label="Attach payment proof"
                            title="Attach payment proof"
                            onClick={() => {
                              setProofDest('record');
                              setProofFor({ id: e.id, month: m });
                              fileRef.current?.click();
                            }}
                          >
                            📎
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
            {exp && (
              <div className="topup prepay">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  placeholder={`Prepay (${c})`}
                  value={prepay[e.id] ?? ''}
                  onClick={(ev) => ev.stopPropagation()}
                  onChange={(ev) =>
                    setPrepay((p) => ({
                      ...p,
                      [e.id]: ev.target.value,
                    }))
                  }
                />
                <span className="muted small">
                  {prepayText(e, remaining)}
                </span>
              </div>
            )}
          </div>
        );
      })}

      {finished.length > 0 && (
        <div className="card">
          <h3>Completed</h3>
          {finished.map((e) => {
            const hist = [...(e.paidMonths ?? [])].sort();
            return (
            <div className="row" key={e.id} style={{ display: 'block' }}>
              <details>
                <summary
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    cursor: 'pointer',
                    listStyle: 'none',
                  }}
                >
                  <div className="row-main">
                    <span>
                      {e.name}
                      <small className="muted">
                        {' '}
                        ended {monthLabel(e.endDate!.slice(0, 7))} ·{' '}
                        {hist.length} payment{hist.length === 1 ? '' : 's'}
                      </small>
                    </span>
                  </div>
                  <span className="amt">{fmtMoney(e.amount, c)}/mo</span>
                  <button
                    className="btn icon"
                    onClick={(ev) => {
                      ev.preventDefault();
                      startEdit(e);
                    }}
                    aria-label="Edit EMI"
                  >
                    ✎
                  </button>
                  <button
                    className="btn icon"
                    onClick={(ev) => {
                      ev.preventDefault();
                      deleteEmi(e.id);
                    }}
                    aria-label="Delete EMI"
                  >
                    ×
                  </button>
                </summary>
                <div className="muted small" style={{ marginTop: 6 }}>
                  {hist.map((m) => {
                    const d = e.paidDetails?.[m];
                    return (
                      <div key={m} style={{ marginTop: 2 }}>
                        {monthLabel(m)} · {fmtMoney(e.amount, c)}
                        {d?.mode ? ` · ${d.mode}` : ''}
                        {d?.note ? ` · ${d.note}` : ''}
                        {d?.proof ? (
                          <img
                            className="proof-thumb"
                            style={{
                              width: 34,
                              height: 34,
                              verticalAlign: 'middle',
                              marginLeft: 6,
                              marginTop: 0,
                            }}
                            src={d.proof}
                            alt="Proof"
                            onClick={() =>
                              setPreview({
                                emiId: e.id,
                                month: m,
                                src: d.proof!,
                              })
                            }
                          />
                        ) : (
                          <button
                            className="btn icon"
                            aria-label="Attach payment proof"
                            title="Attach payment proof"
                            onClick={() => {
                              setProofDest('record');
                              setProofFor({ id: e.id, month: m });
                              fileRef.current?.click();
                            }}
                          >
                            📎
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="btn-row" style={{ marginTop: 8 }}>
                  <button
                    className="btn mini"
                    onClick={() => shareRecord(e)}
                  >
                    Share details
                  </button>
                </div>
              </details>
            </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {sect === 'borrow' && (
        <Borrowed focus={focusPerson} resetKey={sectReset} />
      )}
      {sect === 'lent' && (
        <Lends focus={focusPerson} resetKey={sectReset} />
      )}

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
          onRemove={
            preview.emiId !== undefined
              ? () => {
                  const emiId = preview.emiId!;
                  const month = preview.month;
                  const e = emis.find((x) => x.id === emiId);
                  if (e && month) {
                    const pd = { ...e.paidDetails };
                    if (pd[month])
                      pd[month] = { ...pd[month], proof: undefined };
                    updateEmi(emiId, { paidDetails: pd });
                  } else {
                    updateEmi(emiId, { proof: undefined });
                  }
                  setPreview(null);
                }
              : undefined
          }
        />
      )}
    </>
  );
}
