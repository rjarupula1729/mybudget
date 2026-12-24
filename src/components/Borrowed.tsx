import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useBudget } from '../store';
import type { Lent } from '../types';
import {
  daysSinceISO,
  fmtMoney,
  lentBalance,
  lentInterestPaid,
  lentOutstanding,
  lentRepaid,
  lentRepayRows,
  lentSettledTill,
  readImageFile,
  todayISO,
  waCard,
} from '../utils';
import { shareDueImage } from '../shareCard';
import InterestCalc from './Interest';
import ProofView from './ProofView';

const REMIND_FRIENDLY = 15; // no interest — short-term hand loan
const REMIND_INTEREST = 180; // interest borrow — half-yearly

function remindEvery(l: Lent): number {
  return (l.rate ?? 0) > 0 ? REMIND_INTEREST : REMIND_FRIENDLY;
}

// a ping point passed and this cycle isn't deferred via "Later"
function pingDue(l: Lent): boolean {
  const c = Math.floor(daysSinceISO(l.date) / remindEvery(l));
  return c >= 1 && (l.snoozeCycle ?? 0) < c;
}

const outstanding = lentOutstanding;
const balance = lentBalance;
const daysSince = daysSinceISO;

export default function Borrowed({
  focus,
  resetKey,
}: {
  focus?: { person: string; n: number } | null;
  resetKey?: number;
}) {
  const {
    lents,
    addLent,
    updateLent,
    addRepayment,
    deleteLent,
    settings,
  } = useBudget();
  const c = settings.currency;
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [rate, setRate] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'online' | null>(null);
  const [repayFor, setRepayFor] = useState<string | null>(null);
  const [repayAmt, setRepayAmt] = useState('');
  const [repayMode, setRepayMode] = useState<'cash' | 'online' | null>(
    null
  );
  const [repayProof, setRepayProof] = useState<string | null>(null);
  const [repayDate, setRepayDate] = useState(todayISO());
  const [editFor, setEditFor] = useState<string | null>(null);
  const [ePerson, setEPerson] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eDate, setEDate] = useState(todayISO());
  const [eNote, setENote] = useState('');
  const [eRate, setERate] = useState('');
  const [eMode, setEMode] = useState<'cash' | 'online' | null>(null);
  const [proofDest, setProofDest] = useState<'record' | 'repay'>(
    'record'
  );
  const [calcFor, setCalcFor] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [personView, setPersonView] = useState<string | null>(null);
  // re-tapping the active Borrow tab backs out of a person detail
  useEffect(() => setPersonView(null), [resetKey]);
  // dashboard "Due this week" deep-link → open this person's detail
  useEffect(() => {
    if (focus?.person) setPersonView(focus.person);
  }, [focus]);
  const [query, setQuery] = useState('');
  const [pFilter, setPFilter] = useState<
    'all' | 'due' | 'interest' | 'friendly' | 'cash' | 'online'
  >('all');
  const [proofFor, setProofFor] = useState<{
    id: string;
    repayIdx?: number;
  } | null>(null);
  const [preview, setPreview] = useState<{
    src: string;
    lentId?: string;
    repayIdx?: number;
  } | null>(null);
  // fab/HW back: preview → open form → person detail → section list
  useEffect(() => {
    const h = (e: Event) => {
      if (preview) setPreview(null);
      else if (repayFor) {
        setRepayFor(null);
        setRepayMode(null);
        setRepayProof(null);
      } else if (editFor) setEditFor(null);
      else if (calcFor) setCalcFor(null);
      else if (personView) setPersonView(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener('mb:page-back', h);
    return () => window.removeEventListener('mb:page-back', h);
  }, [preview, repayFor, editFor, calcFor, personView]);
  const fileRef = useRef<HTMLInputElement>(null);

  const onProofFile = async (f: File | undefined) => {
    if (!f || !proofFor) return;
    try {
      const url = await readImageFile(f);
      if (proofDest === 'repay') {
        setRepayProof(url);
      } else if (proofFor.repayIdx !== undefined) {
        const l = lents.find((x) => x.id === proofFor.id);
        if (l)
          updateLent(proofFor.id, {
            repaid: l.repaid.map((r, i) =>
              i === proofFor.repayIdx ? { ...r, proof: url } : r
            ),
          });
      } else {
        updateLent(proofFor.id, { proof: url });
      }
    } catch {
      alert('Could not read that image.');
    }
    setProofFor(null);
    setProofDest('record');
    if (fileRef.current) fileRef.current.value = '';
  };

  const owed = lents.filter((l) => l.borrowed);
  // debt = principal + accrued interest; settled only when the
  // combined total is covered — leftover interest stays as balance
  const active = owed.filter((l) => balance(l) > 0);
  const settled = owed.filter((l) => balance(l) <= 0);
  const totalOwed = active.reduce(
    (a, l) => a + Math.max(0, outstanding(l)),
    0
  );
  const totalInt = active.reduce(
    (a, l) => a + (balance(l) - Math.max(0, outstanding(l))),
    0
  );
  // repayments beyond principal = interest paid back so far
  const repaidTotal = owed.reduce(
    (a, l) => a + lentRepaid(l),
    0
  );
  const intPaid = owed.reduce(
    (a, l) => a + lentInterestPaid(l),
    0
  );

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    const r = parseFloat(rate);
    if (!person.trim() || !amt || amt <= 0 || !date || !payMode) return;
    addLent({
      person: person.trim(),
      amount: amt,
      date,
      note: '',
      borrowed: true,
      mode: payMode,
      rate: !isNaN(r) && r > 0 ? r : undefined,
    });
    setPerson('');
    setAmount('');
    setDate(todayISO());
    setRate('');
    setPayMode(null);
    setAddOpen(false);
  };

  const people = [
    ...owed
      .reduce((m, l) => {
        const p = m.get(l.person) ?? {
          person: l.person,
          out: 0,
          n: 0,
          settled: 0,
          due: false,
          snoozed: false,
          hasRate: false,
          cash: false,
          online: false,
        };
        // headline = principal owed; if principal is repaid but
        // interest remains, the row shows that remainder instead
        const out =
          Math.max(0, outstanding(l)) || Math.max(0, balance(l));
        if (out > 0) {
          p.out += out;
          p.n += 1;
          if (pingDue(l)) p.due = true;
          else if (daysSince(l.date) >= remindEvery(l))
            p.snoozed = true;
        } else {
          p.settled += 1;
        }
        if ((l.rate ?? 0) > 0) p.hasRate = true;
        if (l.mode === 'cash') p.cash = true;
        if (l.mode === 'online') p.online = true;
        for (const r of l.repaid) {
          if (r.mode === 'cash') p.cash = true;
          if (r.mode === 'online') p.online = true;
        }
        m.set(l.person, p);
        return m;
      }, new Map<
        string,
        {
          person: string;
          out: number;
          n: number;
          settled: number;
          due: boolean;
          snoozed: boolean;
          hasRate: boolean;
          cash: boolean;
          online: boolean;
        }
      >())
      .values(),
  ];

  const filtered = people.filter(
    (p) =>
      p.person.toLowerCase().includes(query.trim().toLowerCase()) &&
      (pFilter === 'all' ||
        (pFilter === 'due' && p.due) ||
        (pFilter === 'interest' && p.hasRate) ||
        (pFilter === 'friendly' && !p.hasRate) ||
        (pFilter === 'cash' && p.cash) ||
        (pFilter === 'online' && p.online))
  );

  const shareReceipt = (l: Lent) => {
    const last = l.repaid[l.repaid.length - 1];
    if (!last) return;
    const title = `PAID TO — ${l.person.toUpperCase()}`;
    const rows: [string, string][] = [
      ['Amount', fmtMoney(last.amount, c)],
      ['On', last.date],
      ...(last.mode ? ([['Via', last.mode]] as [string, string][]) : []),
      ['Paid so far', fmtMoney(lentRepaid(l), c)],
      ['Still owe', fmtMoney(balance(l), c)],
    ];
    const total: [string, string] = ['PAID', fmtMoney(last.amount, c)];
    const note = 'Thank you!';
    shareDueImage(
      { title, rows, total, note, fileName: 'receipt.png' },
      waCard(title, rows, total, note)
    );
  };

  const shareRecord = (l: Lent) => {
    const title = `SETTLED — ${l.person.toUpperCase()}`;
    const rows: [string, string][] = [
      ['Took', fmtMoney(l.amount, c)],
      ['On', l.date],
      ...(l.mode ? ([['Via', l.mode]] as [string, string][]) : []),
      [l.rate ? 'Rate' : 'Type', l.rate ? `${l.rate}%/yr` : 'friendly'],
      ...(l.note ? ([['Note', l.note]] as [string, string][]) : []),
      ...lentRepayRows(l).map(({ r, split }): [string, string] => [
        ` ${r.date}${r.mode ? ` · ${r.mode}` : ''}${
          (l.rate ?? 0) > 0
            ? split.interest > 0.005 && split.principal > 0.005
              ? ` · ${fmtMoney(split.interest, c)} int + ${fmtMoney(split.principal, c)} prin`
              : split.interest > 0.005
                ? ' · interest'
                : ' · principal'
            : ''
        }`,
        fmtMoney(r.amount, c),
      ]),
    ];
    const total: [string, string] = [
      'PAID',
      fmtMoney(lentRepaid(l), c),
    ];
    const note = 'All settled — thank you!';
    shareDueImage(
      {
        title,
        rows,
        total,
        note,
        fileName: `settled-${l.person.replace(/\s+/g, '-').toLowerCase()}.png`,
      },
      waCard(title, rows, total, note)
    );
  };

  const shareStatement = () => {
    if (!personView) return;
    const recs = owed
      .filter((l) => l.person === personView)
      .sort((a, b) => a.date.localeCompare(b.date));
    const tookTotal = recs.reduce((a, l) => a + l.amount, 0);
    const paid = recs.reduce(
      (a, l) => a + lentRepaid(l),
      0
    );
    const owe = recs.reduce((a, l) => a + balance(l), 0);
    const title = `DUE TO — ${personView.toUpperCase()}`;
    const rows: [string, string][] = [
      ['Took total', fmtMoney(tookTotal, c)],
      ['Repaid', fmtMoney(paid, c)],
      ...recs.map(
        (l): [string, string] => [
          ` ${l.date}`,
          `${fmtMoney(l.amount, c)}${balance(l) <= 0 ? ' settled' : ''}`,
        ]
      ),
    ];
    const total: [string, string] = ['STILL TO PAY', fmtMoney(owe, c)];
    const note =
      owe > 0 ? "I'll settle this soon." : 'All settled — thank you!';
    shareDueImage(
      {
        title,
        rows,
        total,
        note,
        fileName: `statement-${personView.replace(/\s+/g, '-').toLowerCase()}.png`,
      },
      waCard(title, rows, total, note)
    );
  };

  const submitRepay = (l: Lent) => {
    const amt = parseFloat(repayAmt);
    if (!amt || amt <= 0) return;
    addRepayment(
      l.id,
      repayDate || todayISO(),
      Math.min(amt, balance(l)),
      repayMode ?? undefined,
      repayMode === 'online' ? (repayProof ?? undefined) : undefined,
      repayMode === 'cash' ? 'confirmed' : undefined
    );
    setRepayFor(null);
    setRepayAmt('');
    setRepayMode(null);
    setRepayProof(null);
    setRepayDate(todayISO());
  };

  const openEdit = (l: Lent) => {
    setEditFor(l.id);
    setEPerson(l.person);
    setEAmount(String(l.amount));
    setEDate(l.date);
    setENote(l.note);
    setERate(l.rate ? String(l.rate) : '');
    setEMode(l.mode ?? null);
    setRepayFor(null);
    setCalcFor(null);
  };

  const submitEdit = (l: Lent) => {
    const amt = parseFloat(eAmount);
    const r = parseFloat(eRate);
    if (!ePerson.trim() || !amt || amt <= 0 || !eDate) return;
    updateLent(l.id, {
      person: ePerson.trim(),
      amount: amt,
      date: eDate,
      note: eNote.trim(),
      mode: eMode ?? undefined,
      rate: !isNaN(r) && r > 0 ? r : undefined,
    });
    setEditFor(null);
  };

  const visible = personView
    ? active.filter((l) => l.person === personView)
    : [];
  const visibleSettled = personView
    ? settled.filter((l) => l.person === personView)
    : [];

  const addForm = addOpen && (
    <details
      className="card collapse"
      open
      onToggle={(e) => setAddOpen(e.currentTarget.open)}
    >
      <summary>
        <h3>Money you owe</h3>
      </summary>
      <p className="muted small">
        Money you took from someone — track it and repay. Not counted in
        expenses or income.
      </p>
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
          type="number"
          inputMode="decimal"
          min="0"
          step="0.1"
          placeholder="Interest %/yr (optional)"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          aria-label="Interest rate per year"
        />
        <div className="chart-toggle">
          <span className="muted small" style={{ alignSelf: 'center' }}>
            Received via
          </span>
          {(['cash', 'online'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`ct-btn${payMode === m ? ' active' : ''}`}
              onClick={() => setPayMode(m)}
            >
              {m === 'cash' ? '💵 Cash' : '📱 Online'}
            </button>
          ))}
        </div>
        <div className="btn-row">
          <button className="btn mini" type="submit" disabled={!payMode}>
            Add borrowed
          </button>
          <button
            className="btn mini"
            type="button"
            onClick={() => setAddOpen(false)}
          >
            Cancel
          </button>
        </div>
      </form>
    </details>
  );

  return (
    <>
      {personView === null && (
        <>
          <div className="stats">
            <div
              className="card stat"
              style={{ flexDirection: 'row', gap: 0 }}
            >
              <div>
                <span className="stat-label">Still owed</span>
                <span
                  className="stat-value"
                  style={{
                    color:
                      totalOwed + totalInt > 0
                        ? 'var(--danger)'
                        : 'var(--good)',
                  }}
                >
                  {fmtMoney(totalOwed, c)}
                  <small className="stat-sub">
                    {totalInt > 0
                      ? `+${fmtMoney(totalInt, c)} int · `
                      : ''}
                    {active.length} open · {settled.length} settled
                  </small>
                </span>
              </div>
              <div
                style={{ marginLeft: 'auto', textAlign: 'right' }}
              >
                <span className="stat-label">relief</span>
                <span
                  className="stat-value"
                  style={{ color: 'var(--teal)' }}
                >
                  {fmtMoney(repaidTotal, c)}
                  <small className="stat-sub">
                    {totalOwed + totalInt <= 0 && repaidTotal > 0
                      ? 'all clear ✓'
                      : intPaid > 0
                        ? `paid back · +${fmtMoney(intPaid, c)} interest`
                        : 'paid back so far'}
                  </small>
                </span>
              </div>
            </div>
          </div>

          <div className="btn-row">
            <button
              className="btn mini"
              onClick={() => setAddOpen((o) => !o)}
            >
              {addOpen ? '− Add borrowed' : '+ Add borrowed'}
            </button>
          </div>
        </>
      )}

      {personView === null && addForm}

      {personView === null &&
        active.length === 0 &&
        settled.length === 0 && (
          <p className="muted center">Nothing owed right now.</p>
        )}

      {personView === null && people.length > 0 && (
        <div className="card">
          <div className="chart-head">
            <h3>People</h3>
          </div>
          <input
            type="search"
            placeholder="Search by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="chart-toggle" style={{ marginTop: 6 }}>
            {(['all', 'due', 'interest', 'friendly', 'cash', 'online'] as const).map(
              (f) => (
                <button
                  key={f}
                  className={`ct-btn${pFilter === f ? ' active' : ''}`}
                  onClick={() => setPFilter(f)}
                >
                  {f === 'all'
                    ? 'All'
                    : f === 'due'
                      ? 'Due'
                      : f === 'interest'
                        ? 'Interest'
                        : f === 'friendly'
                          ? 'Friendly'
                          : f === 'cash'
                            ? '💵 Cash'
                            : '📱 Online'}
                </button>
              )
            )}
          </div>
          {filtered.length === 0 && (
            <p className="muted small">No matches.</p>
          )}
          {filtered.map((p) => (
            <div
              className="row"
              key={p.person}
              style={{ cursor: 'pointer' }}
              onClick={() => setPersonView(p.person)}
            >
              <div className="row-main">
                <span>
                  {p.person}
                  <small className="muted">
                    {' '}
                    {p.n} active{p.settled > 0 && ` · ${p.settled} settled`}
                  </small>
                </span>
              </div>
              {p.due && (
                <span
                  className="badge badge-warn"
                  title="Follow-up due"
                >
                  🔔
                </span>
              )}
              {!p.due && p.snoozed && (
                <span className="badge" title="Snoozed — next cycle">
                  🔕
                </span>
              )}
              <span
                className="amt"
                style={{
                  color:
                    p.out > 0 ? 'var(--danger)' : 'var(--good)',
                }}
              >
                {p.out > 0 ? `${fmtMoney(p.out, c)} ›` : `₹0 ✓`}
              </span>
            </div>
          ))}
        </div>
      )}

      {personView !== null && (
        <>
          <div className="btn-row">
            <button className="btn mini" onClick={() => setPersonView(null)}>
              ← People
            </button>
            <button
              className="btn mini"
              onClick={() => {
                setPerson(personView);
                setAddOpen((o) => !o);
              }}
            >
              {addOpen ? '−' : '+'} Add for {personView}
            </button>
            <button className="btn mini" onClick={shareStatement}>
              Share
            </button>
          </div>
          {addForm}
          <div className="card stat" style={{ flexDirection: 'row', gap: 0 }}>
            <div>
              <span className="stat-label">still owe</span>
              <span
                className="stat-value"
                style={{
                  color:
                    visible.reduce((a, l) => a + balance(l), 0) > 0
                      ? 'var(--danger)'
                      : 'var(--good)',
                }}
              >
                {fmtMoney(
                  visible.reduce(
                    (a, l) => a + Math.max(0, outstanding(l)),
                    0
                  ),
                  c
                )}
                <small className="stat-sub">
                  {(() => {
                    const intPart = visible.reduce(
                      (a, l) =>
                        a +
                        (balance(l) - Math.max(0, outstanding(l))),
                      0
                    );
                    return `${intPart > 0 ? `+${fmtMoney(intPart, c)} int · ` : ''}took ${fmtMoney(
                      owed
                        .filter((l) => l.person === personView)
                        .reduce((a, l) => a + l.amount, 0),
                      c
                    )}`;
                  })()}
                </small>
              </span>
            </div>
            <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
              <span className="stat-label">repaid</span>
              <span
                className="stat-value"
                style={{ color: 'var(--teal)' }}
              >
                {fmtMoney(
                  owed
                    .filter((l) => l.person === personView)
                    .reduce(
                      (a, l) => a + lentRepaid(l),
                      0
                    ),
                  c
                )}
                <small className="stat-sub">
                  {(() => {
                    const ip = owed
                      .filter((l) => l.person === personView)
                      .reduce(
                        (a, l) => a + lentInterestPaid(l),
                        0
                      );
                    return ip > 0
                      ? `incl. +${fmtMoney(ip, c)} interest`
                      : 'paid back so far';
                  })()}
                </small>
              </span>
            </div>
          </div>
        </>
      )}

      {visible.map((l) => {
        const days = daysSince(l.date);
        const every = remindEvery(l);
        const cycle = Math.floor(days / every);
        const due = cycle >= 1;
        const snoozed = due && (l.snoozeCycle ?? 0) >= cycle;
        const nextIn = every - (days % every);
        const exp = !!openIds[l.id];
        return (
          <div className="card" key={l.id} id={`lent-${l.id}`}>
            <div
              className="emi-head"
              style={{ cursor: 'pointer' }}
              onClick={() =>
                setOpenIds((s) => ({ ...s, [l.id]: !s[l.id] }))
              }
            >
              <div>
                <strong>{l.person}</strong>
                <div className="muted small">
                  <div>
                    {fmtMoney(Math.max(0, outstanding(l)), c)} owed
                    {l.mode ? ` · ${l.mode}` : ''}
                  </div>
                  <div>· taken {l.date}</div>
                  <div>
                    ·{' '}
                    {(l.rate ?? 0) > 0
                      ? `rate @${l.rate}%/yr`
                      : 'friendly'}
                  </div>
                  {balance(l) - Math.max(0, outstanding(l)) > 0 && (
                    <>
                      <div>
                        · int → +
                        {fmtMoney(
                          balance(l) - Math.max(0, outstanding(l)),
                          c
                        )}
                      </div>
                      <div>· pay → {fmtMoney(balance(l), c)}</div>
                    </>
                  )}
                  {lentSettledTill(l) && (
                    <div>· int settled till {lentSettledTill(l)}</div>
                  )}
                </div>
              </div>
              <div
                className="emi-right"
                onClick={(e) => e.stopPropagation()}
              >
                <span
                  className={`badge${
                    due && !snoozed ? ' badge-warn' : ''
                  }`}
                  title={
                    snoozed ? 'Snoozed — next follow-up cycle' : undefined
                  }
                >
                  {snoozed
                    ? every === REMIND_INTEREST
                      ? `🕕 next in ~${Math.ceil(nextIn / 30)}mo`
                      : `🕕 next in ${nextIn}d`
                    : due
                      ? `🔔 #${cycle} due`
                      : every === REMIND_INTEREST
                        ? `mo ${Math.floor(days / 30)} · next in ~${Math.ceil(
                            nextIn / 30
                          )}mo`
                        : `day ${days} · next in ${nextIn}d`}
                </span>
                {exp && (
                  <>
                <button
                  className="btn icon"
                  onClick={() => {
                    setProofDest('record');
                    setProofFor({ id: l.id });
                    fileRef.current?.click();
                  }}
                  aria-label="Upload proof image"
                  title="Upload proof"
                >
                  📎
                </button>
                <button
                  className="btn icon"
                  onClick={() => openEdit(l)}
                  aria-label="Edit borrowed entry"
                  title="Edit"
                >
                  ✎
                </button>
                <button
                  className="btn icon"
                  onClick={() => deleteLent(l.id)}
                  aria-label="Delete borrowed entry"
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
                    setOpenIds((s) => ({ ...s, [l.id]: !s[l.id] }));
                  }}
                >
                  {exp ? '▴' : '▾'}
                </span>
              </div>
            </div>
            {exp && l.proof && (
              <img
                className="proof-thumb"
                src={l.proof}
                alt="Proof"
                onClick={() =>
                  setPreview({ lentId: l.id, src: l.proof! })
                }
              />
            )}
            {exp && l.repaid.length > 0 && (
              <div className="muted small">
                Repaid {fmtMoney(lentRepaid(l), c)} of{' '}
                {fmtMoney(l.amount, c)}
                {l.repaid[l.repaid.length - 1].mode
                  ? ` · ${l.repaid[l.repaid.length - 1].mode}`
                  : ''}
                {lentRepayRows(l).map(({ r, idx, split }) => (
                  <div key={idx} style={{ marginTop: 2 }}>
                    {r.date} · {fmtMoney(r.amount, c)}
                    {(l.rate ?? 0) > 0 &&
                      ` · ${
                        split.interest > 0.005 &&
                        split.principal > 0.005
                          ? `${fmtMoney(split.interest, c)} int + ${fmtMoney(split.principal, c)} principal`
                          : split.interest > 0.005
                            ? 'interest'
                            : 'principal'
                      }`}
                    {r.mode ? ` · ${r.mode}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                    {r.proof ? (
                      <img
                        className="proof-thumb"
                        style={{
                          width: 34,
                          height: 34,
                          verticalAlign: 'middle',
                          marginLeft: 6,
                          marginTop: 0,
                        }}
                        src={r.proof}
                        alt="Proof"
                        onClick={() =>
                          setPreview({
                            lentId: l.id,
                            repayIdx: idx,
                            src: r.proof!,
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
                          setProofFor({ id: l.id, repayIdx: idx });
                          fileRef.current?.click();
                        }}
                      >
                        📎
                      </button>
                    )}
                    <button
                      className="btn icon"
                      aria-label="Delete repayment"
                      title="Delete repayment"
                      onClick={() =>
                        updateLent(l.id, {
                          repaid: l.repaid.filter((_, j) => j !== idx),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {exp && editFor === l.id && (
              <form
                className="form"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  submitEdit(l);
                }}
              >
                <input
                  type="text"
                  placeholder="Person's name"
                  value={ePerson}
                  onChange={(e) => setEPerson(e.target.value)}
                  required
                />
                <div className="form-row">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="1"
                    placeholder={`Amount (${c})`}
                    value={eAmount}
                    onChange={(e) => setEAmount(e.target.value)}
                    required
                  />
                  <input
                    type="date"
                    value={eDate}
                    onChange={(e) => setEDate(e.target.value)}
                    required
                  />
                </div>
                <div className="form-row">
                  <input
                    type="text"
                    placeholder="Note (optional)"
                    value={eNote}
                    onChange={(e) => setENote(e.target.value)}
                  />
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.1"
                    placeholder="Interest %/yr (optional)"
                    aria-label="Interest rate per year"
                    value={eRate}
                    onChange={(e) => setERate(e.target.value)}
                  />
                </div>
                <div className="chart-toggle">
                  <span
                    className="muted small"
                    style={{ alignSelf: 'center' }}
                  >
                    Received via
                  </span>
                  {(['cash', 'online'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`ct-btn${eMode === m ? ' active' : ''}`}
                      onClick={() => setEMode(m)}
                    >
                      {m === 'cash' ? '💵 Cash' : '📱 Online'}
                    </button>
                  ))}
                </div>
                <div className="btn-row">
                  <button className="btn mini" type="submit" disabled={!eMode}>
                    Save changes
                  </button>
                  <button
                    className="btn mini"
                    type="button"
                    onClick={() => setEditFor(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            {exp && (repayFor === l.id ? (
              repayMode === null ? (
                <div className="btn-row">
                  <span className="muted small">Paid via?</span>
                  <button
                    className="btn mini"
                    onClick={() => setRepayMode('cash')}
                  >
                    💵 Cash
                  </button>
                  <button
                    className="btn mini"
                    onClick={() => setRepayMode('online')}
                  >
                    📱 Online
                  </button>
                  <button
                    className="btn mini"
                    onClick={() => setRepayFor(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                <div className="btn-row">
                  <button
                    className="btn mini"
                    type="button"
                    title="Principal left"
                    onClick={() =>
                      setRepayAmt(
                        String(
                          Math.max(0, Math.round(outstanding(l)))
                        )
                      )
                    }
                  >
                    {fmtMoney(Math.max(0, outstanding(l)), c)}{' '}
                    principal
                  </button>
                  {(l.rate ?? 0) > 0 && (
                    <>
                      <button
                        className="btn mini"
                        type="button"
                        title="Interest accrued so far"
                        onClick={() =>
                          setRepayAmt(
                            (
                              balance(l) -
                              Math.max(0, outstanding(l))
                            ).toFixed(2)
                          )
                        }
                      >
                        +
                        {fmtMoney(
                          balance(l) -
                            Math.max(0, outstanding(l)),
                          c
                        )}{' '}
                        int
                      </button>
                      <button
                        className="btn mini"
                        type="button"
                        title="Full payoff — principal + interest"
                        onClick={() =>
                          setRepayAmt(
                            String(Math.ceil(balance(l)))
                          )
                        }
                      >
                        {fmtMoney(balance(l), c)} total
                      </button>
                    </>
                  )}
                </div>
                <div className="topup">
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      flex: '1 1 100%',
                    }}
                  >
                    <input
                      type="date"
                      value={repayDate}
                      onChange={(e) => setRepayDate(e.target.value)}
                      aria-label="Payment date"
                      title="Payment date"
                      style={{
                        flex: '0 0 auto',
                        width: '8.5em',
                        minWidth: 0,
                      }}
                    />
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
                  </div>
                  <button className="btn" onClick={() => submitRepay(l)}>
                    Paid
                  </button>
                  <button
                    className="btn secondary"
                    onClick={() => {
                      setRepayFor(null);
                      setRepayMode(null);
                      setRepayProof(null);
                    }}
                  >
                    Cancel
                  </button>
                  {repayMode === 'online' && (
                    <>
                      <button
                        className="btn mini"
                        onClick={() => {
                          setProofDest('repay');
                          setProofFor({ id: l.id });
                          fileRef.current?.click();
                        }}
                        title="Attach payment proof"
                      >
                        {repayProof ? '✓ proof' : '📎 proof'}
                      </button>
                      {repayProof && (
                        <img
                          className="proof-thumb"
                          src={repayProof}
                          alt="Proof"
                          onClick={() =>
                            setPreview({ src: repayProof })
                          }
                        />
                      )}
                    </>
                  )}
                </div>
                </>
              )
            ) : (
              <div className="btn-row">
                <button
                  className="btn mini"
                  onClick={() => {
                    setRepayFor(l.id);
                    // default to full payoff — principal + interest
                    setRepayAmt(String(Math.ceil(balance(l))));
                    setRepayMode(null);
                    setRepayDate(todayISO());
                  }}
                >
                  Record repayment
                </button>
                <button
                  className="btn mini"
                  onClick={() =>
                    setCalcFor(calcFor === l.id ? null : l.id)
                  }
                >
                  Interest
                </button>
                {l.repaid.length > 0 && (
                  <button
                    className="btn mini"
                    onClick={() => shareReceipt(l)}
                  >
                    Receipt
                  </button>
                )}
              </div>
            ))}
            {exp && calcFor === l.id && (
              <InterestCalc
                principal={outstanding(l)}
                since={l.date}
                currency={c}
                defaultRate={l.rate}
                shareTitle={`DUE TO — ${l.person.toUpperCase()}`}
                shareRows={[
                  [' Principal', fmtMoney(l.amount, c)],
                  [' Borrowed on', l.date],
                  [' Repaid', fmtMoney(lentRepaid(l), c)],
                  [' Still to pay', fmtMoney(balance(l), c)],
                ]}
                borrowed
              />
            )}
          </div>
        );
      })}

      {visibleSettled.length > 0 && (
        <div className="card">
          <h3>Repaid</h3>
          {visibleSettled.map((l) => (
            <div className="row" key={l.id} style={{ display: 'block' }}>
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
                      {l.person}
                      <small className="muted">
                        {' '}
                        {fmtMoney(l.amount, c)} · {l.repaid.length} payment
                        {l.repaid.length === 1 ? '' : 's'}
                      </small>
                    </span>
                  </div>
                  <span className="chip">repaid</span>
                  <button
                    className="btn icon"
                    onClick={(e) => {
                      e.preventDefault();
                      deleteLent(l.id);
                    }}
                    aria-label="Delete borrowed entry"
                  >
                    ×
                  </button>
                </summary>
                <div className="muted small" style={{ marginTop: 6 }}>
                  <div>
                    took {l.date} ·{' '}
                    {l.rate ? `@${l.rate}%/yr` : 'friendly'}
                    {l.mode ? ` · ${l.mode}` : ''}
                    {l.note ? ` · ${l.note}` : ''}
                    {l.proof ? (
                      <img
                        className="proof-thumb"
                        style={{
                          width: 34,
                          height: 34,
                          verticalAlign: 'middle',
                          marginLeft: 6,
                          marginTop: 0,
                        }}
                        src={l.proof}
                        alt="Proof"
                        onClick={() =>
                          setPreview({ lentId: l.id, src: l.proof! })
                        }
                      />
                    ) : (
                      <button
                        className="btn icon"
                        aria-label="Attach borrow proof"
                        title="Attach borrow proof"
                        onClick={() => {
                          setProofDest('record');
                          setProofFor({ id: l.id });
                          fileRef.current?.click();
                        }}
                      >
                        📎
                      </button>
                    )}
                  </div>
                </div>
                <div className="muted small">
                  {lentRepayRows(l).map(({ r, idx, split }) => (
                  <div key={idx} style={{ marginTop: 2 }}>
                    {r.date} · {fmtMoney(r.amount, c)}
                    {(l.rate ?? 0) > 0 &&
                      ` · ${
                        split.interest > 0.005 &&
                        split.principal > 0.005
                          ? `${fmtMoney(split.interest, c)} int + ${fmtMoney(split.principal, c)} principal`
                          : split.interest > 0.005
                            ? 'interest'
                            : 'principal'
                      }`}
                    {r.mode ? ` · ${r.mode}` : ''}
                    {r.note ? ` · ${r.note}` : ''}
                    {r.proof ? (
                      <img
                        className="proof-thumb"
                        style={{
                          width: 34,
                          height: 34,
                          verticalAlign: 'middle',
                          marginLeft: 6,
                          marginTop: 0,
                        }}
                        src={r.proof}
                        alt="Proof"
                        onClick={() =>
                          setPreview({
                            lentId: l.id,
                            repayIdx: idx,
                            src: r.proof!,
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
                          setProofFor({ id: l.id, repayIdx: idx });
                          fileRef.current?.click();
                        }}
                      >
                        📎
                      </button>
                    )}
                    <button
                      className="btn icon"
                      aria-label="Delete repayment"
                      title="Delete repayment"
                      onClick={() =>
                        updateLent(l.id, {
                          repaid: l.repaid.filter((_, j) => j !== idx),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                {(l.rate ?? 0) > 0 && (
                  <div style={{ marginTop: 4 }}>
                    paid {fmtMoney(lentRepaid(l), c)} —{' '}
                    {fmtMoney(l.amount, c)} principal +{' '}
                    {fmtMoney(lentInterestPaid(l), c)} interest
                  </div>
                )}
                </div>
                <div className="btn-row" style={{ marginTop: 8 }}>
                  <button
                    className="btn mini"
                    onClick={() => shareRecord(l)}
                  >
                    Share details
                  </button>
                </div>
              </details>
            </div>
          ))}
        </div>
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
            preview.lentId !== undefined
              ? () => {
                  const lentId = preview.lentId!;
                  const idx = preview.repayIdx;
                  const l = lents.find((x) => x.id === lentId);
                  if (l && idx !== undefined)
                    updateLent(lentId, {
                      repaid: l.repaid.map((r, i) =>
                        i === idx ? { ...r, proof: undefined } : r
                      ),
                    });
                  else updateLent(lentId, { proof: undefined });
                  setPreview(null);
                }
              : undefined
          }
        />
      )}
    </>
  );
}
