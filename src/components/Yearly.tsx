import { useMemo, useState } from 'react';
import { useBudget } from '../store';
import {
  bankedSavings,
  currentMonthKey,
  emiForMonth,
  fmtCompact,
  incomeForMonth,
  monthKey,
  monthShort,
} from '../utils';

interface Row {
  k: string;
  inc: number;
  out: number;
  sv: number;
}

export default function Yearly() {
  const { expenses, incomes, emis, lents, settings } = useBudget();
  const c = settings.currency;
  const cur = currentMonthKey();
  const curYear = cur.slice(0, 4);
  const curM = Number(cur.slice(5, 7));
  const [selYear, setSelYear] = useState(curYear);

  const years = useMemo(() => {
    const ys = new Set<string>([curYear]);
    for (const x of [...expenses, ...incomes, ...emis, ...lents])
      ys.add(x.date.slice(0, 4));
    return [...ys].sort().reverse();
  }, [expenses, incomes, emis, lents, curYear]);

  const isCur = selYear === curYear;
  const nMonths = isCur ? curM : 12;

  const monthRows = (yy: string, n: number): Row[] =>
    Array.from({ length: n }, (_, i) => {
      const k = `${yy}-${String(i + 1).padStart(2, '0')}`;
      const sp = expenses
        .filter((e) => monthKey(e.date) === k)
        .reduce((a, e) => a + e.amount, 0);
      // every cash flow lands in its entry month, so Left = In − Out
      const lentOut = lents
        .filter((l) => !l.borrowed && monthKey(l.date) === k)
        .reduce((a, l) => a + l.amount, 0);
      const lentIn = lents
        .filter((l) => !l.borrowed)
        .flatMap((l) => l.repaid)
        .filter((r) => monthKey(r.date) === k)
        .reduce((a, r) => a + r.amount, 0);
      const borrIn = lents
        .filter((l) => l.borrowed && monthKey(l.date) === k)
        .reduce((a, l) => a + l.amount, 0);
      const borrOut = lents
        .filter((l) => l.borrowed)
        .flatMap((l) => l.repaid)
        .filter((r) => monthKey(r.date) === k)
        .reduce((a, r) => a + r.amount, 0);
      const inc = incomeForMonth(k, incomes) + lentIn + borrIn;
      const out = sp + emiForMonth(k, emis) + lentOut + borrOut;
      return { k, inc, out, sv: inc - out };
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
  const best = withData.reduce(
    (m, r) => (r.sv > (m?.sv ?? -Infinity) ? r : m),
    withData[0]
  );
  const worst = withData.reduce(
    (m, r) => (r.sv < (m?.sv ?? Infinity) ? r : m),
    withData[0]
  );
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
          <span className="stat-label">Saved</span>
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
          <span className="stat-label">Saved so far · all months</span>
          <span
            className="stat-value"
            style={{
              color: banked >= 0 ? 'var(--good)' : 'var(--danger)',
            }}
          >
            {fmtCompact(banked, c)}
            <small className="stat-sub">
              cumulative — incl. prior years, lent/repaid by entry date
            </small>
          </span>
        </div>
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>Month by month</h3>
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
              Left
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
          return (
          <div className={r.inc || r.out ? 'row' : 'row yr-dim'} key={r.k}>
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
                    d === null
                      ? 'var(--muted)'
                      : d >= 0
                        ? 'var(--good)'
                        : 'var(--danger)',
                }}
              >
                {d === null
                  ? '—'
                  : d === 0
                    ? fmtCompact(0, c)
                    : `${d > 0 ? '▲' : '▼'}${fmtCompact(Math.abs(d), c)}`}
              </span>
            </span>
            {withData.length > 1 && r === best && (
              <span className="pill yr-chip">best</span>
            )}
            {withData.length > 1 && r === worst && (
              <span className="pill yr-chip yr-chip-low">low</span>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}
