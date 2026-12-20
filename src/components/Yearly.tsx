import { useMemo } from 'react';
import { useBudget } from '../store';
import {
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
  const { expenses, incomes, emis, settings } = useBudget();
  const c = settings.currency;
  const cur = currentMonthKey();
  const year = cur.slice(0, 4);
  const curM = Number(cur.slice(5, 7));

  const rows: Row[] = useMemo(
    () =>
      Array.from({ length: curM }, (_, i) => {
        const k = `${year}-${String(i + 1).padStart(2, '0')}`;
        const inc = incomeForMonth(k, incomes);
        const sp = expenses
          .filter((e) => monthKey(e.date) === k)
          .reduce((a, e) => a + e.amount, 0);
        const out = sp + emiForMonth(k, emis);
        return { k, inc, out, sv: inc - out };
      }),
    [expenses, incomes, emis, year, curM]
  );

  const tot = rows.reduce(
    (a, r) => ({ inc: a.inc + r.inc, out: a.out + r.out, sv: a.sv + r.sv }),
    { inc: 0, out: 0, sv: 0 }
  );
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
      <h2 className="page-title">{year} overview</h2>
      <p className="muted sub-title">
        {withData.length} month{withData.length === 1 ? '' : 's'} with data
      </p>

      <div className="stats">
        <div className="card stat">
          <span className="stat-label">Income</span>
          <span className="stat-value" style={{ color: '#2563eb' }}>
            {fmtCompact(tot.inc, c)}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Spent + EMI</span>
          <span className="stat-value" style={{ color: '#0d9488' }}>
            {fmtCompact(tot.out, c)}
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
            </span>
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
          </span>
        </div>
        {rows.map((r) => (
          <div className={r.inc || r.out ? 'row' : 'row yr-dim'} key={r.k}>
            <div className="row-main">
              <span className="row-note">
                {monthShort(r.k)}
                {r.k === cur && ' · now'}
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
            </span>
            {withData.length > 1 && r === best && (
              <span className="pill yr-chip">best</span>
            )}
            {withData.length > 1 && r === worst && (
              <span className="pill yr-chip yr-chip-low">low</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
