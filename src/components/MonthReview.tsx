import { useBudget } from '../store';
import {
  currentMonthKey,
  emiForMonth,
  fmtCompact,
  fmtMoney,
  incomeForMonth,
  monthKey,
  monthShort,
  borrInMonth,
  borrOutMonth,
  lentInMonth,
  lentOutMonth,
  monthLabel,
  ordinalNum,
  shiftMonth,
} from '../utils';

export default function MonthReview() {
  const { expenses, incomes, emis, lents, goals, settings } =
    useBudget();
  const c = settings.currency;
  const month = currentMonthKey();
  const prevM = shiftMonth(month, -1);

  const monthExp = expenses.filter((e) => monthKey(e.date) === month);
  const prevExp = expenses.filter((e) => monthKey(e.date) === prevM);
  const spent = monthExp.reduce((a, e) => a + e.amount, 0);
  const prevSpent = prevExp.reduce((a, e) => a + e.amount, 0);

  // same flow math as the dashboard boxes
  const income =
    incomeForMonth(month, incomes) +
    borrInMonth(month, lents) +
    lentInMonth(month, lents);
  const outflow =
    spent +
    lentOutMonth(month, lents) +
    borrOutMonth(month, lents) +
    emiForMonth(month, emis);
  // money put aside into goals is spent-from-the-pool → not Left
  const goalAdds = goals
    .flatMap((g) => g.history ?? [])
    .filter((h) => monthKey(h.date) === month)
    .reduce((a, h) => a + h.amount, 0);
  const left = income - outflow - goalAdds;

  const byCat = new Map<string, number>();
  const prevCats = new Map<string, number>();
  for (const e of expenses) {
    const k = monthKey(e.date);
    if (k === month)
      byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount);
    else if (k === prevM)
      prevCats.set(e.category, (prevCats.get(e.category) ?? 0) + e.amount);
  }
  let topCat = '';
  let topAmt = 0;
  let jumpCat = '';
  let jumpAmt = 0;
  for (const [cat, amt] of byCat) {
    if (amt > topAmt) {
      topCat = cat;
      topAmt = amt;
    }
    const d = amt - (prevCats.get(cat) ?? 0);
    if (d > jumpAmt) {
      jumpCat = cat;
      jumpAmt = d;
    }
  }
  const biggest = monthExp.reduce(
    (m, e) => (e.amount > (m?.amount ?? 0) ? e : m),
    null as (typeof monthExp)[number] | null
  );
  const todayNum = new Date().getDate();
  const curDaily = Array.from({ length: todayNum }, (_, d) =>
    monthExp
      .filter(
        (e) => e.date === `${month}-${String(d + 1).padStart(2, '0')}`
      )
      .reduce((a, e) => a + e.amount, 0)
  );
  const peakSpend = Math.max(...curDaily, 0);
  const peakDay = curDaily.indexOf(peakSpend) + 1;
  const noSpendDays = curDaily.filter((v) => v === 0).length;

  const prevDiff = spent - prevSpent;

  // regret / worth self-tags → the month's mood report
  const regrets = monthExp.filter((e) => e.mood === 'regret');
  const regAmt = regrets.reduce((a, e) => a + e.amount, 0);
  const regCatMap = new Map<string, number>();
  for (const e of regrets)
    regCatMap.set(
      e.category,
      (regCatMap.get(e.category) ?? 0) + e.amount
    );
  const regTop = [...regCatMap.entries()].sort((a, b) => b[1] - a[1])[0];
  const worthAmt = monthExp
    .filter((e) => e.mood === 'worth')
    .reduce((a, e) => a + e.amount, 0);

  const shareWrap = () => {
    const savedPct =
      income > 0 ? `${Math.round((left / income) * 100)}% saved` : '—';
    void import('../shareCard').then((s) =>
      s.shareWrapped({
        month: monthLabel(month),
        spent: fmtCompact(spent, c),
        income: fmtCompact(income, c),
        left: fmtCompact(left, c),
        topCat:
          spent > 0
            ? `${topCat} · ${Math.round((topAmt / spent) * 100)}%`
            : '—',
        biggest: biggest
          ? `${fmtCompact(biggest.amount, c)} · ${biggest.category} · ${ordinalNum(
              new Date(biggest.date + 'T00:00:00').getDate()
            )}`
          : '—',
        avgPerDay: `${fmtCompact(Math.round(spent / todayNum), c)}/day`,
        noSpend: noSpendDays,
        entries: monthExp.length,
        savedPct,
        fileName: `wrapped-${month}.png`,
      })
    );
  };

  return (
    <>
      <h4 className="rev-title">{monthShort(month)} review</h4>
      {spent <= 0 && income <= 0 ? (
        <p className="muted small">No activity yet this month.</p>
      ) : (
        <div className="rev">
          <div className="rev-row">
            <span className="muted">In / Out / Balance</span>
            <strong>
              {fmtCompact(income, c)} / {fmtCompact(outflow, c)} /{' '}
              <span
                style={{
                  color: left >= 0 ? 'var(--good)' : 'var(--danger)',
                }}
              >
                {fmtCompact(left, c)}
              </span>
            </strong>
          </div>
          {prevSpent > 0 && (
            <div className="rev-row">
              <span className="muted">Spent vs {monthShort(prevM)}</span>
              <strong
                style={{
                  color:
                    prevDiff <= 0 ? 'var(--good)' : 'var(--warn)',
                }}
              >
                {prevDiff >= 0 ? '+' : ''}
                {fmtCompact(prevDiff, c)} (
                {Math.round((spent / prevSpent) * 100)}%)
              </strong>
            </div>
          )}
          {spent > 0 && (
            <>
              <div className="rev-row">
                <span className="muted">Top category</span>
                <strong>
                  {topCat} · {fmtCompact(topAmt, c)} (
                  {Math.round((topAmt / spent) * 100)}%)
                </strong>
              </div>
              {biggest && (
                <div className="rev-row">
                  <span className="muted">Biggest entry</span>
                  <strong>
                    {fmtMoney(biggest.amount, c)} · {biggest.category}
                    {biggest.note ? ` · ${biggest.note}` : ''} ·{' '}
                    {ordinalNum(
                      new Date(biggest.date + 'T00:00:00').getDate()
                    )}
                  </strong>
                </div>
              )}
              {jumpAmt > 0 && (
                <div className="rev-row">
                  <span className="muted">Biggest jump</span>
                  <strong>
                    {jumpCat} +{fmtCompact(jumpAmt, c)} vs {monthShort(prevM)}
                  </strong>
                </div>
              )}
              {peakSpend > 0 && (
                <div className="rev-row">
                  <span className="muted">Peak day</span>
                  <strong>
                    {ordinalNum(peakDay)} · {fmtMoney(peakSpend, c)}
                  </strong>
                </div>
              )}
              <div className="rev-row">
                <span className="muted">Daily avg</span>
                <strong>
                  {fmtCompact(Math.round(spent / todayNum), c)}
                  /day · {noSpendDays} no-spend of {todayNum}
                </strong>
              </div>
              {regAmt > 0 && (
                <div className="rev-row">
                  <span className="muted">Regretted 😤</span>
                  <strong style={{ color: 'var(--warn)' }}>
                    {fmtCompact(regAmt, c)}
                    {regTop
                      ? ` · mostly ${regTop[0]}`
                      : ''}
                  </strong>
                </div>
              )}
              {worthAmt > 0 && (
                <div className="rev-row">
                  <span className="muted">Worth it 😌</span>
                  <strong>{fmtCompact(worthAmt, c)}</strong>
                </div>
              )}
            </>
          )}
          <button
            className="btn mini"
            style={{ marginTop: 10 }}
            onClick={shareWrap}
          >
            ✨ Share {monthShort(month)} Wrapped
          </button>
        </div>
      )}
    </>
  );
}
