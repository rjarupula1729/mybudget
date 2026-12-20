import { useBudget } from '../store';
import {
  currentMonthKey,
  fmtCompact,
  fmtMoney,
  monthKey,
  monthShort,
  ordinalNum,
  shiftMonth,
} from '../utils';

export default function MonthReview() {
  const { expenses, settings } = useBudget();
  const c = settings.currency;
  const month = currentMonthKey();
  const prevM = shiftMonth(month, -1);

  const spent = expenses
    .filter((e) => monthKey(e.date) === month)
    .reduce((a, e) => a + e.amount, 0);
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
  const todayNum = new Date().getDate();
  const curDaily = Array.from({ length: todayNum }, (_, d) =>
    expenses
      .filter(
        (e) => e.date === `${month}-${String(d + 1).padStart(2, '0')}`
      )
      .reduce((a, e) => a + e.amount, 0)
  );
  const peakSpend = Math.max(...curDaily, 0);
  const peakDay = curDaily.indexOf(peakSpend) + 1;
  const noSpendDays = curDaily.filter((v) => v === 0).length;

  return (
    <>
      <h4 className="rev-title">{monthShort(month)} review</h4>
      {spent <= 0 ? (
        <p className="muted small">No expenses yet this month.</p>
      ) : (
        <div className="rev">
          <div className="rev-row">
            <span className="muted">Top category</span>
            <strong>
              {topCat} · {fmtCompact(topAmt, c)} (
              {Math.round((topAmt / spent) * 100)}%)
            </strong>
          </div>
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
            <span className="muted">No-spend days</span>
            <strong>
              {noSpendDays} of {todayNum}
            </strong>
          </div>
        </div>
      )}
    </>
  );
}
