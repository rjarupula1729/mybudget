import type { Emi, Expense, Income, Lent, SavingsGoal, Settings } from './types';
import {
  currentMonthKey,
  daysInMonth,
  daysUntil,
  emiForMonth,
  fmtMoney,
  incomeForMonth,
  lentBalance,
  monthKey,
  monthsUntil,
  borrInMonth,
  borrOutMonth,
  lentInMonth,
  lentOutMonth,
  nextDebitIso,
  ordinalNum,
  shiftMonth,
} from './utils';

export type SuggestionTab =
  | 'dashboard'
  | 'income'
  | 'expenses'
  | 'emis'
  | 'goals'
  | 'settings';

export interface Suggestion {
  level: 'danger' | 'warn' | 'info' | 'good';
  text: string;
  tab?: SuggestionTab; // where to navigate when tapped
  targetId?: string; // DOM id to scroll to on that page
  sect?: 'emi' | 'borrow' | 'lent'; // sub-screen on the Ledger page
}

export function buildSuggestions(
  expenses: Expense[],
  incomes: Income[],
  emis: Emi[],
  goals: SavingsGoal[],
  settings: Settings,
  lents: Lent[] = []
): Suggestion[] {
  const s: Suggestion[] = [];
  const cur = currentMonthKey();
  const prev = shiftMonth(cur, -1);
  const dayOfMonth = new Date().getDate();
  const dim = daysInMonth(cur);
  const elapsed = dayOfMonth / dim; // fraction of the month gone
  const curExp = expenses.filter((e) => monthKey(e.date) === cur);
  const prevExp = expenses.filter((e) => monthKey(e.date) === prev);
  const sum = (xs: Expense[]) => xs.reduce((a, e) => a + e.amount, 0);
  const curTotal = sum(curExp);
  const prevTotal = sum(prevExp);
  const income = incomeForMonth(cur, incomes);
  const c = settings.currency;
  const activeEmis = emis.filter(
    (e) => !e.endDate || monthsUntil(e.endDate) > 0
  );
  const emiTotal = activeEmis.reduce((a, e) => a + e.amount, 0);
  const emiDue = emiForMonth(cur, emis);

  if (!income)
    s.push({
      level: 'warn',
      tab: 'income',
      text: "Log this month's salary in the Income tab to unlock savings insights.",
    });
  if (!expenses.length)
    s.push({
      level: 'warn',
      tab: 'expenses',
      text: 'Add your first expense to start tracking.',
    });
  else if (!curExp.length)
    s.push({
      level: 'info',
      tab: 'expenses',
      text: 'No expenses logged this month yet.',
    });

  const byCat = (xs: Expense[]) => {
    const m = new Map<string, number>();
    for (const e of xs) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    return m;
  };
  const curCats = byCat(curExp);
  const prevCats = byCat(prevExp);

  for (const [cat, amt] of curCats) {
    const budget = settings.budgets[cat];
    if (budget && budget > 0) {
      if (amt > budget)
        s.push({
          level: 'danger',
          tab: 'expenses',
          text: `${cat}: ${fmtMoney(amt, c)} spent — over your ${fmtMoney(budget, c)} budget by ${fmtMoney(amt - budget, c)}.`,
        });
      else {
        const used = amt / budget;
        const ahead = used - elapsed > 0.25;
        if (used >= 0.8 || ahead)
          s.push({
            level: 'warn',
            tab: 'expenses',
            text: `${cat}: ${fmtMoney(amt, c)} of ${fmtMoney(budget, c)} budget used (${Math.round(used * 100)}%)` +
              (ahead && used < 0.8
                ? ` by day ${dayOfMonth} — on pace to exceed it.`
                : '.'),
          });
      }
    }
    const p = prevCats.get(cat) ?? 0;
    const floor = income ? income * 0.03 : 1000;
    if (p > 0 && amt > p * 1.25 && amt - p >= floor)
      s.push({
        level: 'warn',
        tab: 'expenses',
        text: `${cat} spending is up ${Math.round((amt / p - 1) * 100)}% vs last month (${fmtMoney(p, c)} → ${fmtMoney(amt, c)}).`,
      });
  }

  if (curTotal > 0 && curCats.size > 2) {
    let topCat = '';
    let topAmt = 0;
    for (const [cat, amt] of curCats)
      if (amt > topAmt) {
        topCat = cat;
        topAmt = amt;
      }
    const share = topAmt / curTotal;
    if (share >= 0.35)
      s.push({
        level: 'warn',
        tab: 'expenses',
        text: `${topCat} is your biggest expense at ${Math.round(share * 100)}% of this month's spending (${fmtMoney(topAmt, c)}). Consider a budget cap for it in Settings.`,
      });
  }

  if (prevTotal > 0 && curTotal > prevTotal * 1.2)
    s.push({
      level: 'warn',
      tab: 'expenses',
      text: `Total spending is up ${Math.round((curTotal / prevTotal - 1) * 100)}% vs last month.`,
    });
  else if (prevTotal > 0 && curTotal < prevTotal * 0.85)
    s.push({
      level: 'good',
      tab: 'expenses',
      text: `Spending is down ${Math.round((1 - curTotal / prevTotal) * 100)}% vs last month. Keep it up.`,
    });

  // the spendable pool = income + borrowed + lent-back — matches the dashboard
  const pool = income + borrInMonth(cur, lents) + lentInMonth(cur, lents);
  if (pool > 0) {
    const outflow =
      curTotal + emiDue + lentOutMonth(cur, lents) + borrOutMonth(cur, lents);
    const saved = pool - outflow;
    const rate = (saved / pool) * 100;
    if (saved < 0)
      s.push({
        level: 'danger',
        tab: 'dashboard',
        text: `This month's outflow (${fmtMoney(outflow, c)}) exceeds your income by ${fmtMoney(-saved, c)}.`,
      });
    else if (rate < settings.savingsTargetPct) {
      const cut = (pool * settings.savingsTargetPct) / 100 - saved;
      s.push({
        level: 'warn',
        tab: 'dashboard',
        text: `Savings rate ${rate.toFixed(0)}% is below your ${settings.savingsTargetPct}% target. Cut ~${fmtMoney(cut, c)} of spending to get back on track.`,
      });
    } else
      s.push({
        level: 'good',
        tab: 'dashboard',
        text: `Savings rate ${rate.toFixed(0)}% — on target (${settings.savingsTargetPct}%).`,
      });

    // savings added this month → positive confirmation
    const monthGoalAdds = goals
      .flatMap((g) =>
        (g.history ?? []).map((h) => ({ ...h, name: g.name }))
      )
      .filter((h) => monthKey(h.date) === cur);
    const monthAddTotal = monthGoalAdds.reduce((a, h) => a + h.amount, 0);
    if (monthAddTotal > 0) {
      const names = [...new Set(monthGoalAdds.map((h) => h.name))].join(
        ', '
      );
      const banked = goals.reduce((a, g) => a + g.savedAmount, 0);
      s.push({
        level: 'good',
        tab: 'goals',
        text: `Savings hit this month: +${fmtMoney(monthAddTotal, c)} to ${names} — ${fmtMoney(banked, c)} banked in goals.`,
      });
    }

    if (emiTotal > 0) {
      const burden = (emiTotal / pool) * 100;
      if (burden > 50)
        s.push({
          level: 'danger',
          tab: 'emis',
          text: `EMIs take ${burden.toFixed(0)}% of income — very high. Avoid new loans and prioritize the highest-interest EMI.`,
        });
      else if (burden > 40)
        s.push({
          level: 'warn',
          tab: 'emis',
          text: `EMI burden is ${burden.toFixed(0)}% of income — above the recommended 40% limit.`,
        });
    }

    // money-management plan — where to cut, and how income splits
    // into needs / wants / savings (50·30·20 guideline)
    const ESSENTIAL = new Set([
      'Rent / Housing',
      'Current / Electricity Bill',
      'Groceries',
      'Petrol / Fuel',
      'Transport',
      'Utilities',
      'Health',
      'Education',
    ]);
    const disc = [...curCats.entries()]
      .filter(([cat]) => !ESSENTIAL.has(cat))
      .sort((a, b) => b[1] - a[1]);
    const needsTotal =
      emiDue +
      [...curCats.entries()]
        .filter(([cat]) => ESSENTIAL.has(cat))
        .reduce((a, [, v]) => a + v, 0);

    // amount to cut: get under income if overspent, else reach target
    const need =
      saved < 0
        ? -saved
        : outflow - (pool * (100 - settings.savingsTargetPct)) / 100;
    if (need > 0 && disc.length) {
      const discTotal = disc.reduce((a, [, v]) => a + v, 0);
      const [d1, d2] = disc;
      const cut1 = Math.round((Math.min(need, discTotal) * d1[1]) / discTotal);
      const levers = d2
        ? `${d1[0]} −${fmtMoney(cut1, c)} + ${d2[0]} −${fmtMoney(Math.min(need, discTotal) - cut1, c)}`
        : `${d1[0]} −${fmtMoney(Math.min(need, discTotal), c)}`;
      s.push({
        level: saved < 0 ? 'danger' : 'info',
        tab: 'expenses',
        text:
          saved < 0
            ? `Plan to get under income — cut ~${fmtMoney(need, c)}: ${levers}.`
            : `Plan to reach ${settings.savingsTargetPct}% savings — cut ~${fmtMoney(need, c)}: ${levers}.`,
      });
    }

    const needsPct = Math.round((needsTotal / pool) * 100);
    if (needsTotal > pool * 0.55)
      s.push({
        level: 'warn',
        tab: 'dashboard',
        text: `Needs + EMIs take ${needsPct}% of income (${fmtMoney(needsTotal, c)}) — above the ~50% guideline. Lowering rent/EMI load or growing income frees the most.`,
      });
    else if (needsTotal > 0)
      s.push({
        level: 'info',
        tab: 'dashboard',
        text: `Income split: needs + EMIs ${needsPct}% (${fmtMoney(needsTotal, c)}) of ${fmtMoney(pool, c)} — rest is wants + savings. Healthy line is ~50%.`,
      });
  }

  // spending pace projection
  const projected = Math.round(
    (curTotal / Math.max(dayOfMonth, 1)) * dim
  );
  if (curTotal > 0) {
    if (income > 0 && projected + emiTotal > income)
      s.push({
        level: 'warn',
        tab: 'expenses',
        text: `Pace check: ${fmtMoney(curTotal / dayOfMonth, c)}/day projects ~${fmtMoney(projected, c)} this month — plus EMIs that exceeds income. Slow down discretionary spend.`,
      });
    else
      s.push({
        level: 'info',
        tab: 'expenses',
        text: `Pace: ${fmtMoney(Math.round(curTotal / dayOfMonth), c)}/day — projected ~${fmtMoney(projected, c)} this month.`,
      });
  }

  // EMI debits due within 3 days (skip ones already marked paid)
  for (const e of activeEmis) {
    const day = new Date(e.date + 'T00:00:00').getDate();
    const nextIso = nextDebitIso(day);
    if (e.paidMonths?.includes(monthKey(nextIso))) continue;
    const d = daysUntil(nextIso);
    if (d <= 3)
      s.push({
        level: d === 0 ? 'danger' : 'warn',
        tab: 'emis',
        sect: 'emi',
        targetId: `emi-${e.id}`,
        text: `${e.name} EMI ${fmtMoney(e.amount, c)} debits ${
          d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`
        } (the ${ordinalNum(day)}).`,
      });
  }

  for (const e of activeEmis) {
    if (!e.endDate) continue;
    const m = monthsUntil(e.endDate);
    if (m <= 3)
      s.push({
        level: 'good',
        tab: 'emis',
        targetId: `emi-${e.id}`,
        text: `${e.name} EMI ends in ${m} month${m === 1 ? '' : 's'} — freeing ${fmtMoney(e.amount, c)}/month. Redirect it to savings.`,
      });
  }

  for (const g of goals) {
    const goalSlug = g.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (g.targetAmount > 0 && g.savedAmount >= g.targetAmount) {
      s.push({
        level: 'good',
        tab: 'goals',
        targetId: `goal-${goalSlug}`,
        text: `"${g.name}" reached its target 🎉 — set your next goal to keep the streak going.`,
      });
      continue;
    }
    if (!g.deadline) continue;
    const mLeft = monthsUntil(g.deadline);
    const remaining = g.targetAmount - g.savedAmount;
    if (mLeft <= 0) {
      s.push({
        level: 'warn',
        tab: 'goals',
        targetId: `goal-${goalSlug}`,
        text: `Saving "${g.name}" passed its deadline — ${fmtMoney(remaining, c)} still to go.`,
      });
      continue;
    }
    const need = remaining / mLeft;
    if (income > 0 && need > income * 0.4)
      s.push({
        level: 'warn',
        tab: 'goals',
        targetId: `goal-${goalSlug}`,
        text: `Saving "${g.name}" needs ${fmtMoney(need, c)}/month for ${mLeft} months — that may be too aggressive.`,
      });
    else
      s.push({
        level: 'info',
        tab: 'goals',
        targetId: `goal-${goalSlug}`,
        text: `Saving "${g.name}": put aside ${fmtMoney(need, c)}/month to hit the deadline.`,
      });
  }

  // pending lends idle 15+ days → follow-up reminders
  for (const l of lents) {
    const pending = lentBalance(l); // principal + accrued − repaid
    if (pending <= 0) continue;
    const days = Math.floor(
      (Date.now() - new Date(l.date + 'T00:00:00').getTime()) / 86_400_000
    );
    // friendly cadence 15d, interest ~6mo — snoozed cycles stay quiet
    const period = (l.rate ?? 0) > 0 ? 180 : 15;
    const cycle = Math.floor(days / period);
    if (cycle < 1 || (l.snoozeCycle ?? 0) >= cycle) continue;
    if (l.borrowed)
      s.push({
        level: 'warn',
        tab: 'emis',
        sect: 'borrow',
        targetId: `lent-${l.id}`,
        text: `You owe ${l.person} ${fmtMoney(pending, c)} — ${days} days since borrowed.`,
      });
    else
      s.push({
        level: 'warn',
        tab: 'emis',
        sect: 'lent',
        targetId: `lent-${l.id}`,
        text: `${fmtMoney(pending, c)} owed by ${l.person} — ${days} days since lent (follow-up #${cycle} due).`,
      });
  }

  // backup-age nag — data lives only in IndexedDB on this device
  const lastBak = Number(
    localStorage.getItem('mybudget-last-backup') ?? 0
  );
  const hasData =
    expenses.length + lents.length + emis.length + goals.length > 3;
  if (hasData) {
    const bakDays = lastBak
      ? Math.floor((Date.now() - lastBak) / 86_400_000)
      : Infinity;
    if (bakDays === Infinity)
      s.push({
        level: 'warn',
        tab: 'settings',
        text: 'No backup yet — your data lives only on this device. Export one from Settings.',
      });
    else if (bakDays > 30)
      s.push({
        level: 'warn',
        tab: 'settings',
        text: `Backup is ${bakDays}d old — export a fresh copy from Settings.`,
      });
  }

  // weekly digest — Sundays: this week's spend vs last week's
  if (new Date().getDay() === 0) {
    const now = Date.now();
    const sumBetween = (from: number, to: number) =>
      expenses
        .filter((e) => {
          const t = Date.parse(`${e.date}T00:00:00`);
          return t >= from && t < to;
        })
        .reduce((a, e) => a + e.amount, 0);
    const thisWeek = sumBetween(now - 6 * 86_400_000, now + 86_400_000);
    const lastWeek = sumBetween(now - 13 * 86_400_000, now - 6 * 86_400_000);
    if (thisWeek > 0 || lastWeek > 0) {
      const delta = thisWeek - lastWeek;
      const pct =
        lastWeek > 0 ? Math.round((delta / lastWeek) * 100) : 0;
      s.push({
        level: delta > 0 ? 'warn' : 'good',
        tab: 'expenses',
        text:
          delta > 0
            ? `Week so far ${fmtMoney(thisWeek, c)} — up ${pct}% on last week's ${fmtMoney(lastWeek, c)}.`
            : `Week so far ${fmtMoney(thisWeek, c)} — ${lastWeek > 0 ? `${-pct}% below` : 'vs'} last week's ${fmtMoney(lastWeek, c)}.`,
      });
    }
  }

  const order = { danger: 0, warn: 1, info: 2, good: 3 };
  return s.sort((a, b) => order[a.level] - order[b.level]);
}
