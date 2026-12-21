import { useMemo, useState } from 'react';
import { useBudget } from '../store';
import {
  bankedSavings,
  currentMonthKey,
  emiDueInMonth,
  fmtCompact,
  lentOutstanding,
  monthKey,
  monthShort,
} from '../utils';

interface Row {
  k: string;
  inc: number;
  out: number;
  sv: number;
  ins: [string, number][];
  outs: [string, number][];
}

export default function Yearly() {
  const { expenses, incomes, emis, lents, goals, settings } =
    useBudget();
  const c = settings.currency;
  const cur = currentMonthKey();
  const curYear = cur.slice(0, 4);
  const curM = Number(cur.slice(5, 7));
  const [selYear, setSelYear] = useState(curYear);

  const years = useMemo(() => {
    const ys = new Set<string>([curYear]);
    for (const x of [...expenses, ...incomes, ...emis, ...lents]) {
      const y = x.date.slice(0, 4);
      if (y <= curYear) ys.add(y); // no future-dated year columns
    }
    return [...ys].sort(); // past → current, left → right
  }, [expenses, incomes, emis, lents, curYear]);

  const isCur = selYear === curYear;
  const nMonths = isCur ? curM : 12;

  const monthRows = (yy: string, n: number): Row[] =>
    Array.from({ length: n }, (_, i) => {
      const k = `${yy}-${String(i + 1).padStart(2, '0')}`;
      // every cash flow lands in its entry month, so Left = In − Out;
      // items keep each record's name so nothing hides inside a total
      const ins: [string, number][] = [];
      const outs: [string, number][] = [];
      incomes
        .filter((x) => monthKey(x.date) === k)
        .forEach((x) => ins.push([x.source, x.amount]));
      lents.forEach((l) => {
        if (l.borrowed && monthKey(l.date) === k)
          ins.push([`Borrowed · ${l.person}`, l.amount]);
        if (!l.borrowed && monthKey(l.date) === k)
          outs.push([`Lent · ${l.person}`, l.amount]);
        l.repaid
          .filter((r) => monthKey(r.date) === k)
          .forEach((r) =>
            (l.borrowed ? outs : ins).push([
              `Repaid · ${l.person}`,
              r.amount,
            ])
          );
      });
      expenses
        .filter((e) => monthKey(e.date) === k)
        .forEach((e) =>
          outs.push([e.note ? `${e.category} · ${e.note}` : e.category, e.amount])
        );
      emis
        .filter((e) => emiDueInMonth(e, k))
        .forEach((e) => outs.push([`EMI · ${e.name}`, e.amount]));
      goals.forEach((g) =>
        (g.history ?? [])
          .filter((h) => monthKey(h.date) === k)
          .forEach((h) => outs.push([`Goal · ${g.name}`, h.amount]))
      );
      const inc = ins.reduce((a, [, v]) => a + v, 0);
      const out = outs.reduce((a, [, v]) => a + v, 0);
      return { k, inc, out, sv: inc - out, ins, outs };
    });

  const rows = useMemo(
    () => monthRows(selYear, nMonths),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, incomes, emis, lents, selYear, nMonths]
  );
  const prevRows = useMemo(
    () => monthRows(String(Number(selYear) - 1), 12),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, incomes, emis, lents, selYear]
  );

  // all-time cumulative savings — every month incl. prior years
  const banked = useMemo(
    () => bankedSavings(expenses, incomes, emis, lents, cur),
    [expenses, incomes, emis, lents, cur]
  );
  // net position: banked (balance + goals) + money still out on
  // lend, minus what you still owe
  const lentPending = lents
    .filter((l) => !l.borrowed)
    .reduce((a, l) => a + lentOutstanding(l), 0);
  const borrowPending = lents
    .filter((l) => l.borrowed)
    .reduce((a, l) => a + lentOutstanding(l), 0);
  const netWorth = banked + lentPending - borrowPending;

  const tot = rows.reduce(
    (a, r) => ({ inc: a.inc + r.inc, out: a.out + r.out, sv: a.sv + r.sv }),
    { inc: 0, out: 0, sv: 0 }
  );
  const prevTot = prevRows.reduce(
    (a, r) => ({ inc: a.inc + r.inc, out: a.out + r.out, sv: a.sv + r.sv }),
    { inc: 0, out: 0, sv: 0 }
  );
  const prevYear = String(Number(selYear) - 1);
  const yoySub = (v: number, p: number) => {
    if (!p) return null;
    const d = v - p;
    const pct = Math.round((d / Math.abs(p)) * 100);
    return (
      <small
        className="stat-sub"
        style={{ color: d >= 0 ? 'var(--good)' : 'var(--danger)' }}
      >
        {d >= 0 ? '▲' : '▼'}
        {Math.abs(pct)}% vs {prevYear}
      </small>
    );
  };

  const withData = rows.filter((r) => r.inc > 0 || r.out > 0);
  const rate = tot.inc > 0 ? Math.round((tot.sv / tot.inc) * 100) : null;

  return (
    <div>
      <h2 className="page-title">{selYear} overview</h2>
      <p className="muted sub-title">
        {withData.length} month{withData.length === 1 ? '' : 's'} with data
      </p>

      <div className="daily-months">
        {years.map((y) => (
          <button
            key={y}
            className={y === selYear ? 'ct-btn active' : 'ct-btn'}
            onClick={() => setSelYear(y)}
          >
            {y === curYear ? `${y} *` : y}
          </button>
        ))}
      </div>

      <div className="stats stats-3">
        <div className="card stat">
          <span className="stat-label">In · incl. lends/borrows</span>
          <span className="stat-value" style={{ color: '#2563eb' }}>
            {fmtCompact(tot.inc, c)}
            {yoySub(tot.inc, prevTot.inc)}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Out · incl. lent/repaid</span>
          <span className="stat-value" style={{ color: '#0d9488' }}>
            {fmtCompact(tot.out, c)}
            {yoySub(tot.out, prevTot.out)}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Balance</span>
          <span className="stat-value">
            <span
              style={{
                color: tot.sv >= 0 ? 'var(--good)' : 'var(--danger)',
              }}
            >
              {fmtCompact(tot.sv, c)}
              {rate !== null && <small className="stat-sub">{rate}% rate</small>}
              {yoySub(tot.sv, prevTot.sv)}
            </span>
          </span>
        </div>
      </div>

      <div className="stats">
        <div className="card stat">
          <span className="stat-label">Net worth · all months</span>
          <span
            className="stat-value"
            style={{
              color: netWorth >= 0 ? 'var(--good)' : 'var(--danger)',
            }}
          >
            {fmtCompact(netWorth, c)}
            <small className="stat-sub">
              balance + goals + pending lends − pending borrows
            </small>
          </span>
        </div>
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>Month</h3>
          <span className="yr-legend">
            <span>
              <span className="dot" style={{ background: '#2563eb' }} />
              In
            </span>
            <span>
              <span className="dot" style={{ background: '#0d9488' }} />
              Out
            </span>
            <span>
              <span className="dot" style={{ background: '#16a34a' }} />
              Balance
            </span>
            <span>
              <span
                className="dot"
                style={{ background: 'var(--muted)' }}
              />
              MoM
            </span>
          </span>
        </div>
        {rows.map((r, i) => {
          // Jan compares against Dec of the previous year
          const p = i > 0 ? rows[i - 1] : prevRows[11];
          const d =
            p && (p.inc > 0 || p.out > 0 || r.inc > 0 || r.out > 0)
              ? r.sv - p.sv
              : null;
          // % move in Left vs previous month — from a ₹0 baseline any
          // move reads as a full ±100% swing
          const pct =
            d !== null && d !== 0 && p
              ? p.sv !== 0
                ? Math.round((d / Math.abs(p.sv)) * 100)
                : d > 0
                  ? 100
                  : -100
              : null;
          const nums = (
            <>
              <div className="row-main">
                <span className="row-note">
                  {monthShort(r.k)}
                  {r.k === cur && ' *'}
                </span>
              </div>
              <span className="yr-nums">
                <span className="yr-in">{fmtCompact(r.inc, c)}</span>
                <span className="yr-out">{fmtCompact(r.out, c)}</span>
                <span
                  className="yr-sv"
                  style={{
                    color: r.sv >= 0 ? 'var(--good)' : 'var(--danger)',
                  }}
                >
                  {fmtCompact(r.sv, c)}
                </span>
                <span
                  className="yr-mom"
                  style={{
                    color:
                      d === null || d === 0
                        ? 'var(--muted)'
                        : d > 30
                          ? 'var(--info)'
                          : d > 0
                            ? 'var(--warn)'
                            : 'var(--danger)',
                  }}
                >
                  {d === null
                    ? '—'
                    : d === 0
                      ? '0%'
                      : `${pct! > 0 ? '+' : ''}${pct}%`}
                </span>
              </span>
            </>
          );
          const hasItems = r.ins.length > 0 || r.outs.length > 0;
          if (!hasItems)
            return (
              <div className="row yr-dim" key={r.k}>
                {nums}
              </div>
            );
          return (
            <div className="row" key={r.k} style={{ display: 'block' }}>
              <details>
                <summary className="yr-sum">
                  {nums}
                </summary>
                <div className="yr-items muted small">
                  {r.ins.map(([n, v], j) => (
                    <div className="yr-item" key={`in${j}`}>
                      <span>{n}</span>
                      <span className="yr-in">+{fmtCompact(v, c)}</span>
                    </div>
                  ))}
                  {r.outs.map(([n, v], j) => (
                    <div className="yr-item" key={`out${j}`}>
                      <span>{n}</span>
                      <span className="yr-out">−{fmtCompact(v, c)}</span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </div>
  );
}
