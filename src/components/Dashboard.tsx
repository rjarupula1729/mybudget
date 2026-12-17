import { useState, type ReactNode } from 'react';
import { useBudget } from '../store';
import { buildSuggestions } from '../suggestions';
import {
  PALETTE,
  currentMonthKey,
  fmtCompact,
  fmtMoney,
  incomeForMonth,
  monthKey,
  monthLabel,
  monthShort,
  monthsUntil,
  shiftMonth,
  todayISO,
} from '../utils';
import { Donut, type Slice } from './Donut';

type View = 'all' | 'spent' | 'emis' | 'income' | 'savings';

// suggested split of the month's leftover money
const SAVINGS_PLAN = [
  { name: 'Emergency Fund', pct: 50 },
  { name: 'Savings', pct: 30 },
  { name: 'Entertainment', pct: 20 },
];

const VIEW_META: Record<View, { title: string; empty: string }> = {
  all: { title: 'This month’s money', empty: 'No data yet.' },
  spent: { title: 'Expense breakdown', empty: 'No expenses this month.' },
  emis: { title: 'EMI breakdown', empty: 'No active EMIs.' },
  income: { title: 'Income sources', empty: 'No income logged this month.' },
  savings: { title: 'Savings split', empty: 'Nothing saved yet.' },
};

export default function Dashboard() {
  const {
    expenses,
    incomes,
    emis,
    goals,
    lents,
    settings,
    addGoal,
    updateGoal,
  } = useBudget();
  const [view, setView] = useState<View>('all');
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  const [applied, setApplied] = useState<string[]>([]);
  const c = settings.currency;
  const month = currentMonthKey();

  const monthExp = expenses.filter((e) => monthKey(e.date) === month);
  const monthInc = incomes.filter((i) => monthKey(i.date) === month);
  const income = incomeForMonth(month, incomes, settings.monthlyIncome);
  const spent = monthExp.reduce((a, e) => a + e.amount, 0);
  const activeEmis = emis.filter(
    (e) => !e.endDate || monthsUntil(e.endDate) > 0
  );
  const emiTotal = activeEmis.reduce((a, e) => a + e.amount, 0);
  const netLent =
    lents
      .filter((l) => monthKey(l.date) === month)
      .reduce((a, l) => a + l.amount, 0) -
    lents
      .flatMap((l) => l.repaid)
      .filter((r) => monthKey(r.date) === month)
      .reduce((a, r) => a + r.amount, 0);
  const est = income - spent - emiTotal - netLent;
  const rate = income > 0 ? (est / income) * 100 : null;

  const slice = (entries: [string, number][]): Slice[] =>
    entries
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value,
        color: PALETTE[i % PALETTE.length],
      }));

  const byCat = new Map<string, number>();
  for (const e of monthExp)
    byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount);
  const spentSlices = slice([...byCat.entries()]);

  const emiSlices = activeEmis.map((e, i) => ({
    label: e.name,
    value: e.amount,
    color: PALETTE[i % PALETTE.length],
  }));

  const bySource = new Map<string, number>();
  for (const i of monthInc)
    bySource.set(i.source, (bySource.get(i.source) ?? 0) + i.amount);
  const incomeSlices = monthInc.length
    ? slice([...bySource.entries()])
    : income > 0
      ? [{ label: 'Default income', value: income, color: PALETTE[0] }]
      : [];

  const fundedGoals = goals.filter((g) => g.savedAmount > 0);
  const goalTotal = fundedGoals.reduce((a, g) => a + g.savedAmount, 0);
  const savingsSlices: Slice[] = fundedGoals.map((g, i) => ({
    label: g.name,
    value: g.savedAmount,
    color: PALETTE[i % PALETTE.length],
  }));
  if (fundedGoals.length && est > goalTotal)
    savingsSlices.push({
      label: 'Unallocated',
      value: est - goalTotal,
      color: '#94a3b8',
    });
  if (!fundedGoals.length && est > 0)
    savingsSlices.push({ label: 'Savings', value: est, color: '#16a34a' });

  const allSlices: Slice[] = [];
  if (spent > 0) allSlices.push({ label: 'Spent', value: spent, color: '#0d9488' });
  if (emiTotal > 0)
    allSlices.push({ label: 'EMIs', value: emiTotal, color: '#475569' });
  if (netLent > 0)
    allSlices.push({ label: 'Lent', value: netLent, color: '#d97706' });
  if (income > 0 && est > 0)
    allSlices.push({ label: 'Savings', value: est, color: '#16a34a' });

  const views: Record<View, { slices: Slice[]; center: string }> = {
    all: {
      slices: allSlices,
      center: rate !== null ? `${rate.toFixed(0)}% saved` : 'This month',
    },
    spent: { slices: spentSlices, center: fmtMoney(spent, c) },
    emis: { slices: emiSlices, center: `${fmtMoney(emiTotal, c)}/mo` },
    income: { slices: incomeSlices, center: fmtMoney(income, c) },
    savings: {
      slices: savingsSlices,
      center: fmtMoney(Math.max(est, 0), c),
    },
  };

  const current = views[view];
  const viewTotal = current.slices.reduce((a, s) => a + s.value, 0);
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const toggle = (v: View) => setView((prev) => (prev === v ? 'all' : v));

  const sugs = buildSuggestions(expenses, incomes, emis, goals, settings);
  for (const l of lents) {
    const pending =
      l.amount - l.repaid.reduce((a, r) => a + r.amount, 0);
    if (pending <= 0) continue;
    const days = Math.floor(
      (Date.now() - new Date(l.date + 'T00:00:00').getTime()) / 86_400_000
    );
    if (days >= 15)
      sugs.push({
        level: 'warn',
        text: `${fmtMoney(pending, c)} owed by ${l.person} — ${days} days since lent (follow-up #${Math.floor(days / 15)} due).`,
      });
  }

  // 6-month trend — stacked: savings (top) + EMIs + spent (bottom)
  const trend = Array.from({ length: 6 }, (_, i) =>
    shiftMonth(month, i - 5)
  ).map((k) => {
    const sp = expenses
      .filter((e) => monthKey(e.date) === k)
      .reduce((a, e) => a + e.amount, 0);
    const em = emis
      .filter(
        (e) =>
          monthKey(e.date) <= k &&
          (!e.endDate || monthKey(e.endDate) >= k)
      )
      .reduce((a, e) => a + e.amount, 0);
    const sv = Math.max(
      incomeForMonth(k, incomes, settings.monthlyIncome) - sp - em,
      0
    );
    return {
      k,
      total: sp + em + sv,
      inc: incomeForMonth(k, incomes, settings.monthlyIncome),
      // render order top → bottom
      segs: [
        { label: 'Savings', value: sv, color: '#16a34a' },
        { label: 'EMIs', value: em, color: '#475569' },
        { label: 'Spent', value: sp, color: '#0d9488' },
      ],
    };
  });
  const tMax = Math.max(...trend.map((t) => t.total), 1);
  const lMax = Math.max(
    ...trend.flatMap((t) => t.segs.map((s) => s.value)),
    1
  );
  const SERIES = [
    { label: 'Spent', color: '#0d9488' },
    { label: 'EMIs', color: '#475569' },
    { label: 'Savings', color: '#16a34a' },
    { label: 'Income', color: '#2563eb' },
  ];
  const SEL_LABEL: Record<string, string> = {
    spent: 'Spent',
    emis: 'EMIs',
    savings: 'Savings',
    income: 'Income',
  };
  const selMeta = view !== 'all' ? SERIES.find((s) => s.label === SEL_LABEL[view]) : undefined;
  const selVals = trend.map((t) =>
    selMeta?.label === 'Income'
      ? t.inc
      : (t.segs.find((s) => s.label === selMeta?.label)?.value ?? 0)
  );
  const selMax = Math.max(...selVals, 1);
  const lineSeries = selMeta ? [selMeta] : SERIES;
  const lineMax = selMeta ? selMax : lMax;
  const linePts = lineSeries.map((s) =>
    trend.map((t, i) => {
      const v =
        s.label === 'Income'
          ? t.inc
          : (t.segs.find((g) => g.label === s.label)?.value ?? 0);
      return {
        x: 20 + i * (260 / (trend.length - 1)),
        y: 100 - (v / lineMax) * 90,
        v,
      };
    })
  );

  const applyPlan = (name: string, amt: number) => {
    const entry = { date: todayISO(), amount: amt };
    const g = goals.find(
      (x) => x.name.toLowerCase() === name.toLowerCase()
    );
    if (g)
      updateGoal(g.id, {
        savedAmount: g.savedAmount + amt,
        history: [...(g.history ?? []), entry],
      });
    else
      addGoal({
        name,
        targetAmount: amt * 12, // a year of this contribution
        savedAmount: amt,
        history: [entry],
      });
    setApplied((xs) => [...xs, name]);
  };

  const statBtn = (v: View, label: string, value: ReactNode) => (
    <button
      className={view === v ? 'card stat stat-btn stat-active' : 'card stat stat-btn'}
      onClick={() => toggle(v)}
    >
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </button>
  );

  return (
    <>
      <div>
        <h2 className="page-title">{greeting}</h2>
        <p className="muted sub-title">{monthLabel(month)} overview</p>
      </div>

      <div className="stats">
        {statBtn(
          'income',
          'Income',
          <>
            {income ? fmtMoney(income, c) : '—'}
            {monthInc.length > 0 && (
              <small className="stat-sub">
                {monthInc.length} entr{monthInc.length === 1 ? 'y' : 'ies'}
              </small>
            )}
          </>
        )}
        {statBtn('spent', 'Spent', fmtMoney(spent, c))}
        {statBtn('emis', 'EMIs / month', fmtMoney(emiTotal, c))}
        {statBtn(
          'savings',
          'Est. savings',
          <span style={{ color: est < 0 ? 'var(--danger)' : 'var(--good)' }}>
            {income ? fmtMoney(est, c) : '—'}
            {rate !== null && (
              <small className="stat-sub">{rate.toFixed(0)}% rate</small>
            )}
          </span>
        )}
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>{VIEW_META[view].title}</h3>
          {view !== 'all' && (
            <button className="btn mini" onClick={() => setView('all')}>
              ‹ Overview
            </button>
          )}
        </div>
        {current.slices.length === 0 ? (
          <p className="muted">{VIEW_META[view].empty}</p>
        ) : (
          <div className="donut-wrap">
            <Donut
              data={current.slices}
              centerLabel={current.center}
              formatValue={(v) => fmtMoney(v, c)}
            />
            <ul className="legend">
              {current.slices.map((sl) => (
                <li key={sl.label}>
                  <span className="dot" style={{ background: sl.color }} />
                  <span className="legend-label">{sl.label}</span>
                  <span className="legend-amt">
                    {fmtMoney(sl.value, c)}{' '}
                    <span className="legend-pct">
                      {viewTotal ? Math.round((sl.value / viewTotal) * 100) : 0}%
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>6-month trend</h3>
          <div className="chart-toggle">
            {(['bar', 'line'] as const).map((t) => (
              <button
                key={t}
                className={chartType === t ? 'ct-btn active' : 'ct-btn'}
                onClick={() => setChartType(t)}
              >
                {t === 'bar' ? 'Bars' : 'Line'}
              </button>
            ))}
          </div>
        </div>
        {chartType === 'bar' ? (
          <div className="trend">
            {trend.map((t, ti) => {
              if (selMeta) {
                const v = selVals[ti];
                return (
                  <div className="trend-col" key={t.k}>
                    <span className="trend-amt">
                      {v > 0 ? fmtCompact(v, c) : ''}
                    </span>
                    <div className="trend-bar-wrap">
                      <div
                        className="trend-seg"
                        title={`${selMeta.label}: ${fmtCompact(v, c)}`}
                        style={{
                          height: `${Math.max((v / selMax) * 100, v > 0 ? 4 : 2)}%`,
                          background:
                            t.k === month && selMeta.label === 'Spent'
                              ? 'var(--teal-dark)'
                              : selMeta.color,
                          borderRadius: '6px 6px 0 0',
                        }}
                      >
                        {(v / selMax) * 100 >= 9 && (
                          <span className="seg-val">{fmtCompact(v, c)}</span>
                        )}
                      </div>
                    </div>
                    <span className="trend-label">{monthShort(t.k)}</span>
                  </div>
                );
              }
              const topIdx = t.segs.findIndex((s) => s.value > 0);
              return (
                <div className="trend-col" key={t.k}>
                  <span className="trend-amt">
                    {t.total > 0 ? fmtCompact(t.total, c) : ''}
                  </span>
                  <div className="trend-bar-wrap">
                    <div className="trend-stack">
                      {t.segs.map(
                        (s, i) =>
                          s.value > 0 && (
                            <div
                              key={s.label}
                              className="trend-seg"
                              title={`${s.label}: ${fmtCompact(s.value, c)}`}
                              style={{
                                height: `${(s.value / tMax) * 100}%`,
                                background:
                                  t.k === month && s.label === 'Spent'
                                    ? 'var(--teal-dark)'
                                    : s.color,
                                borderRadius:
                                  i === topIdx ? '6px 6px 0 0' : undefined,
                              }}
                            >
                              {(s.value / tMax) * 100 >= 9 && (
                                <span className="seg-val">
                                  {fmtCompact(s.value, c)}
                                </span>
                              )}
                            </div>
                          )
                      )}
                    </div>
                  </div>
                  <span className="trend-label">{monthShort(t.k)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="trend-line-wrap">
            <svg viewBox="0 0 300 112" className="linechart">
              {linePts.map((pts, si) => (
                <g key={lineSeries[si].label}>
                  <polyline
                    fill="none"
                    stroke={lineSeries[si].color}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                  {pts.map((p, i) => (
                    <g key={i}>
                      {p.v > 0 && (
                        <text
                          x={p.x}
                          y={Math.max(p.y - 7, 8)}
                          textAnchor="middle"
                          className="line-val"
                        >
                          {fmtCompact(p.v, c)}
                        </text>
                      )}
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r="3.5"
                        fill="#fff"
                        stroke={lineSeries[si].color}
                        strokeWidth="2"
                      >
                        <title>
                          {`${lineSeries[si].label} ${monthShort(trend[i].k)}: ${fmtCompact(p.v, c)}`}
                        </title>
                      </circle>
                    </g>
                  ))}
                </g>
              ))}
            </svg>
            <div className="line-labels">
              {trend.map((t) => (
                <span key={t.k} className="trend-label">
                  {monthShort(t.k)}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="trend-legend">
          {SERIES.map((l) => (
            <span key={l.label}>
              <span className="dot" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Where to control</h3>
        {income > 0 && est > 0 && (
          <div className="plan">
            <p className="muted small">
              Suggested split of this month's {fmtMoney(est, c)} leftover:
            </p>
            {SAVINGS_PLAN.map((p) => {
              const amt = Math.round((est * p.pct) / 100);
              if (amt <= 0) return null;
              const g = goals.find(
                (x) => x.name.toLowerCase() === p.name.toLowerCase()
              );
              const done =
                applied.includes(p.name) ||
                !!g?.history?.some((h) => monthKey(h.date) === month);
              return (
                <div className="row" key={p.name}>
                  <div className="row-main">
                    <span className="row-note">
                      {p.name}{' '}
                      <small className="muted">{p.pct}% of savings</small>
                    </span>
                  </div>
                  <span className="amt">{fmtMoney(amt, c)}</span>
                  <button
                    className="btn mini"
                    disabled={done}
                    onClick={() => applyPlan(p.name, amt)}
                  >
                    {done ? 'Added' : 'Add'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {sugs.length === 0 ? (
          <p className="muted">Everything looks fine.</p>
        ) : (
          <ul className="sugs">
            {sugs.map((sg, i) => (
              <li key={i} className={`sug sug-${sg.level}`}>
                {sg.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
