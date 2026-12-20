import type { Emi, Expense, Income, Lent, SavingsGoal, Settings } from './types';
import {
  currentMonthKey,
  daysUntil,
  emiForMonth,
  fmtMoney,
  incomeForMonth,
  monthKey,
  monthsUntil,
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
  sect?: 'emi' | 'borrow' | 'lent'; // sub-screen on the EMIs page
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
      else if (amt >= budget * 0.8 && amt < budget)
        s.push({
          level: 'warn',
          tab: 'expenses',
          text: `${cat}: ${fmtMoney(amt, c)} of ${fmtMoney(budget, c)} budget used (${Math.round((amt / budget) * 100)}%).`,
        });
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

  if (income > 0) {
    // net lent this month — money out minus repayments in (matches
    // the dashboard's Left-this-month figure)
    const netLent =
      lents
        .filter((l) => !l.borrowed && monthKey(l.date) === cur)
        .reduce((a, l) => a + l.amount, 0) -
      lents
        .filter((l) => !l.borrowed)
        .flatMap((l) => l.repaid)
        .filter((r) => monthKey(r.date) === cur)
        .reduce((a, r) => a + r.amount, 0);
    const outflow = curTotal + emiDue + netLent;
    const saved = income - outflow;
    const rate = (saved / income) * 100;
    if (saved < 0)
      s.push({
        level: 'danger',
        tab: 'dashboard',
        text: `This month's outflow (${fmtMoney(outflow, c)}) exceeds your income by ${fmtMoney(-saved, c)}.`,
      });
    else if (rate < settings.savingsTargetPct) {
      const cut = (income * settings.savingsTargetPct) / 100 - saved;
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

    if (emiTotal > 0) {
      const burden = (emiTotal / income) * 100;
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
        : outflow - (income * (100 - settings.savingsTargetPct)) / 100;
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

    const needsPct = Math.round((needsTotal / income) * 100);
    if (needsTotal > income * 0.55)
      s.push({
        level: 'warn',
        tab: 'dashboard',
        text: `Needs + EMIs take ${needsPct}% of income (${fmtMoney(needsTotal, c)}) — above the ~50% guideline. Lowering rent/EMI load or growing income frees the most.`,
      });
    else if (needsTotal > 0)
      s.push({
        level: 'info',
        tab: 'dashboard',
        text: `Income split: needs + EMIs ${needsPct}% (${fmtMoney(needsTotal, c)}) of ${fmtMoney(income, c)} — rest is wants + savings. Healthy line is ~50%.`,
      });
  }

  // spending pace projection
  const dayOfMonth = new Date().getDate();
  const [cy, cm] = cur.split('-').map(Number);
  const dim = new Date(cy, cm, 0).getDate();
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
    if (!g.deadline || g.savedAmount >= g.targetAmount) continue;
    const goalSlug = g.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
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
    const pending = l.amount - l.repaid.reduce((a, r) => a + r.amount, 0);
    if (pending <= 0) continue;
    const days = Math.floor(
      (Date.now() - new Date(l.date + 'T00:00:00').getTime()) / 86_400_000
    );
    if (days < 15) continue;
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
        text: `${fmtMoney(pending, c)} owed by ${l.person} — ${days} days since lent (follow-up #${Math.floor(days / 15)} due).`,
      });
  }

  const order = { danger: 0, warn: 1, info: 2, good: 3 };
  return s.sort((a, b) => order[a.level] - order[b.level]);
}
