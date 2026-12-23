import { useMemo, useState, type ReactNode } from 'react';
import { useBudget } from '../store';
import type { Suggestion } from '../suggestions';
import {
  PALETTE,
  bankedSavings,
  currentMonthKey,
  daysInMonth,
  daysUntil,
  emiDueInMonth,
  emiForMonth,
  fmtCompact,
  fmtMoney,
  incomeForMonth,
  borrInMonth,
  borrOutMonth,
  lentBalance,
  lentInMonth,
  lentOutMonth,
  monthKey,
  monthLabel,
  monthShort,
  monthsUntil,
  netBorrMonth,
  netLentMonth,
  nextDebitIso,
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
  all: { title: 'Monthly money', empty: 'No data yet.' },
  spent: { title: 'Expense breakdown', empty: 'No expenses this month.' },
  emis: { title: 'EMI breakdown', empty: 'No active EMIs.' },
  income: { title: 'Income sources', empty: 'No income logged this month.' },
  savings: { title: 'Savings split', empty: 'Nothing saved yet.' },
};

export interface DueNav {
  tab: 'emis' | 'expenses';
  sect?: 'emi' | 'lent' | 'borrow';
  targetId?: string;
  person?: string;
}

export default function Dashboard({
  sugs,
  onOpenLedger,
  onOpenDue,
}: {
  sugs: Suggestion[];
  onOpenLedger: (s: 'lent' | 'borrow') => void;
  onOpenDue: (n: DueNav) => void;
}) {
  const {
    expenses,
    incomes,
    emis,
    goals,
    lents,
    recurring,
    reminders,
    addReminder,
    deleteReminder,
    settings,
    addGoal,
    updateGoal,
    updateLent,
  } = useBudget();
  const [view, setView] = useState<View>('all');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'daily'>(
    'bar'
  );
  const [dailyMonth, setDailyMonth] = useState(currentMonthKey());
  const [applied, setApplied] = useState<string[]>([]);
  const [remDate, setRemDate] = useState(todayISO());
  const [remNote, setRemNote] = useState('');
  const c = settings.currency;
  const month = currentMonthKey();

  const monthExp = useMemo(
    () => expenses.filter((e) => monthKey(e.date) === month),
    [expenses, month]
  );
  const monthInc = useMemo(
    () => incomes.filter((i) => monthKey(i.date) === month),
    [incomes, month]
  );
  const income = incomeForMonth(month, incomes);
  const spent = monthExp.reduce((a, e) => a + e.amount, 0);
  const activeEmis = emis.filter(
    (e) =>
      monthKey(e.date) <= month &&
      (!e.endDate || monthsUntil(e.endDate) > 0)
  );
  const emiTotal = activeEmis.reduce((a, e) => a + e.amount, 0);
  // only EMIs already debited (or marked paid) count against this month
  const emiDue = emiForMonth(month, emis);
  // gross lend/borrow flows — repaid money lands on its real side:
  // lent paid back → money in; borrow repaid → money out
  const { lentIn, lentOut, borrIn, borrOut } = useMemo(
    () => ({
      lentIn: lentInMonth(month, lents),
      lentOut: lentOutMonth(month, lents),
      borrIn: borrInMonth(month, lents),
      borrOut: borrOutMonth(month, lents),
    }),
    [lents, month]
  );
  const moneyIn = income + borrIn + lentIn;
  const moneyOut = spent + lentOut + borrOut; // before EMIs
  const estMonth = moneyIn - moneyOut - emiDue;
  // goal contributions in a given month — money put aside, not spendable
  const goalAddIn = useMemo(
    () => (k: string) =>
      goals
        .flatMap((g) => g.history ?? [])
        .filter((h) => monthKey(h.date) === k)
        .reduce((a, h) => a + h.amount, 0),
    [goals]
  );
  // previous month's leftover → real MoM delta
  const prev = shiftMonth(month, -1);
  const prevLeft = useMemo(() => {
    const inc = incomeForMonth(prev, incomes);
    const sp = expenses
      .filter((e) => monthKey(e.date) === prev)
      .reduce((a, e) => a + e.amount, 0);
    const em = emiForMonth(prev, emis);
    return (
      inc +
      netBorrMonth(prev, lents) -
      sp -
      em -
      netLentMonth(prev, lents)
    );
  }, [expenses, incomes, emis, lents, prev]);
  // banked savings: this month's leftover compounds with all prior months
  const firstKey = useMemo(
    () =>
      [...expenses, ...incomes, ...emis, ...lents].reduce(
        (min, x) => {
          const k = monthKey(x.date);
          return k < min ? k : min;
        },
        month
      ),
    [expenses, incomes, emis, lents, month]
  );
  const est = useMemo(
    () => bankedSavings(expenses, incomes, emis, lents, month),
    [expenses, incomes, emis, lents, month]
  );
  // free = leftover minus money already put aside into goals
  const monthGoalAdd = goalAddIn(month);
  const freeMonth = estMonth - monthGoalAdd;
  const freeEst =
    est -
    goals
      .flatMap((g) => g.history ?? [])
      .filter((h) => h.date.slice(0, 7) <= month)
      .reduce((a, h) => a + h.amount, 0);
  const rate =
    moneyIn > 0 ? (estMonth / moneyIn) * 100 : null;
  const momDelta =
    firstKey < month ? freeMonth - (prevLeft - goalAddIn(prev)) : null;

  // money events landing in the next 7 days — EMI debits, recurring
  // rules, lend/borrow follow-ups
  const dueSoon = useMemo(() => {
    const items: {
      label: string;
      amt: number;
      when: string;
      d: number;
      late?: boolean;
      go: DueNav;
      snooze?: { id: string; cycle: number };
    }[] = [];
    const tag = (d: number) =>
      d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d}d`;
    for (const e of activeEmis) {
      const day = new Date(e.date + 'T00:00:00').getDate();
      // latest debit already due but unmarked → overdue nag until paid
      let overdue: string | null = null;
      for (
        let m = month;
        m >= monthKey(e.date);
        m = shiftMonth(m, -1)
      ) {
        if (e.paidMonths?.includes(m)) continue;
        const iso = `${m}-${String(
          Math.min(day, daysInMonth(m))
        ).padStart(2, '0')}`;
        if (iso <= todayISO()) {
          overdue = iso;
          break;
        }
      }
      if (overdue) {
        const ago = -daysUntil(overdue);
        items.push({
          label: `${e.name} EMI`,
          amt: e.amount,
          when: ago === 0 ? 'today' : `${ago}d overdue`,
          d: -ago,
          late: ago > 0,
          go: { tab: 'emis', sect: 'emi', targetId: `emi-${e.id}` },
        });
        continue;
      }
      const nxt = nextDebitIso(day);
      if (e.paidMonths?.includes(monthKey(nxt))) continue;
      const d = daysUntil(nxt);
      if (d <= 7)
        items.push({
          label: `${e.name} EMI`,
          amt: e.amount,
          when: tag(d),
          d,
          go: { tab: 'emis', sect: 'emi', targetId: `emi-${e.id}` },
        });
    }
    for (const r of recurring) {
      // an EMI's "repeat monthly" rule echoes the same debit — the EMI
      // row already covers it (name + amount match)
      if (
        r.kind === 'expense' &&
        activeEmis.some(
          (e) =>
            e.name.trim().toLowerCase() ===
              r.label.trim().toLowerCase() && e.amount === r.amount
        )
      )
        continue;
      const d = daysUntil(nextDebitIso(r.dayOfMonth));
      if (d <= 7)
        items.push({
          label: `${r.label} · ${r.kind === 'income' ? 'income' : 'auto'}`,
          amt: r.amount,
          when: tag(d),
          d,
          go: { tab: 'expenses' },
        });
    }
    for (const l of lents) {
      const pending = lentBalance(l); // principal + accrued − repaid
      if (pending <= 0) continue;
      const days = Math.floor(
        (Date.now() - new Date(l.date + 'T00:00:00').getTime()) /
          86_400_000
      );
      // friendly loans ping every 15d, interest loans every ~6mo —
      // same cadence as the card badge (remindEvery)
      const period = (l.rate ?? 0) > 0 ? 180 : 15;
      const go: DueNav = {
        tab: 'emis',
        sect: l.borrowed ? 'borrow' : 'lent',
        person: l.person,
        targetId: `lent-${l.id}`,
      };
      const lbl = l.borrowed
        ? `Repay ${l.person}`
        : `${l.person} follow-up`;
      // snoozed → aim at the next cycle's ping point instead
      const dueCycle = Math.max(1, Math.floor(days / period));
      const target =
        (l.snoozeCycle ?? 0) >= dueCycle ? dueCycle + 1 : dueCycle;
      const d = target * period - days;
      if (d > 7) continue;
      const snooze = { id: l.id, cycle: dueCycle };
      if (d < 0)
        items.push({
          label: lbl,
          amt: pending,
          when: `${-d}d overdue`,
          d,
          late: true,
          go,
          snooze,
        });
      else
        items.push({
          label: lbl,
          amt: pending,
          when: tag(d),
          d,
          go,
          snooze,
        });
    }
    return items.sort((a, b) => a.d - b.d);
  }, [activeEmis, recurring, lents, month]);

  // days in a row ending yesterday under a day's fair share of income —
  // today's spend is still incomplete so it can't break the streak
  const streak = useMemo(() => {
    if (moneyIn <= 0) return 0;
    const share = moneyIn / daysInMonth(month);
    const byDay = new Map<string, number>();
    for (const e of monthExp) {
      if (e.note === 'EMI') continue; // EMI debits would break it unfairly
      byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.amount);
    }
    let n = 0;
    for (let d = new Date().getDate() - 1; d >= 1; d--) {
      const iso = `${month}-${String(d).padStart(2, '0')}`;
      if ((byDay.get(iso) ?? 0) <= share) n++;
      else break;
    }
    return n;
  }, [monthExp, moneyIn, month]);

  // no-spend streak — consecutive clean days ending yesterday, with the
  // all-time best kept on-device (Duolingo-style motivator)
  const noSpend = useMemo(() => {
    const spent = new Set(
      expenses.filter((e) => e.note !== 'EMI').map((e) => e.date)
    );
    const minDate = expenses.reduce(
      (m, e) => (e.date < m ? e.date : m),
      '9999'
    );
    const now = new Date();
    let n = 0;
    for (let i = 1; i <= 500; i++) {
      const t = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - i
      );
      const iso = `${t.getFullYear()}-${String(
        t.getMonth() + 1
      ).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      if (iso < minDate || spent.has(iso)) break;
      n++;
    }
    const best = Math.max(
      n,
      Number(localStorage.getItem('mb:nospend-best') ?? 0)
    );
    localStorage.setItem('mb:nospend-best', String(best));
    return { n, best };
  }, [expenses]);

  const slice = (entries: [string, number][]): Slice[] =>
    entries
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value,
        color: PALETTE[i % PALETTE.length],
      }));

  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of monthExp)
      m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    return m;
  }, [monthExp]);
  const spentSlices = slice([...byCat.entries()]);
  if (lentOut > 0)
    spentSlices.push({ label: 'Lent', value: lentOut, color: '#d97706' });
  if (borrOut > 0)
    spentSlices.push({
      label: 'Borrow repaid',
      value: borrOut,
      color: '#b45309',
    });

  const emiSlices = activeEmis
    .filter((e) => emiDueInMonth(e, month))
    .map((e, i) => ({
      label: e.name,
      value: e.amount,
      color: PALETTE[i % PALETTE.length],
    }));

  const bySource = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of monthInc)
      m.set(i.source, (m.get(i.source) ?? 0) + i.amount);
    return m;
  }, [monthInc]);
  const incomeSlices = monthInc.length
    ? slice([...bySource.entries()])
    : income > 0
      ? [{ label: 'Default income', value: income, color: PALETTE[0] }]
      : [];
  if (borrIn > 0)
    incomeSlices.push({
      label: 'Borrowed',
      value: borrIn,
      color: '#8b5cf6',
    });
  if (lentIn > 0)
    incomeSlices.push({
      label: 'Lent back',
      value: lentIn,
      color: '#0891b2',
    });

  const goalMonthAdd = (g: (typeof goals)[number]) =>
    (g.history ?? [])
      .filter((h) => monthKey(h.date) === month)
      .reduce((a, h) => a + h.amount, 0);
  // required pace this month per deadline goal — same math as Goals' "Needs X/month"
  const monthGoalNeed = goals
    .filter((g) => g.targetAmount > 0 && g.deadline)
    .reduce((a, g) => {
      const need =
        (g.targetAmount - (g.savedAmount - goalMonthAdd(g))) /
        Math.max(monthsUntil(g.deadline!), 1);
      return a + Math.max(need, 0);
    }, 0);
  const monthGoalMet = monthGoalNeed > 0 && monthGoalAdd >= monthGoalNeed;
  // goals whose target was crossed with a contribution this month
  const partyGoals = goals.filter(
    (g) =>
      g.targetAmount > 0 &&
      g.savedAmount >= g.targetAmount &&
      (g.history ?? []).some((h) => monthKey(h.date) === month)
  );
  const savingsSlices: Slice[] = goals
    .map((g, i) => ({
      label: g.name,
      value: goalMonthAdd(g),
      color: PALETTE[i % PALETTE.length],
    }))
    .filter((s) => s.value > 0);
  if (freeMonth > 0)
    savingsSlices.push({
      label: 'Balance',
      value: freeMonth,
      color: '#16a34a',
    });
  if (estMonth < 0)
    savingsSlices.push({
      label: 'Deficit',
      value: -estMonth,
      color: '#dc2626',
    });

  const allSlices: Slice[] = [];
  if (moneyOut > 0)
    allSlices.push({
      label: 'Expenses',
      value: moneyOut,
      color: '#0d9488',
    });
  if (emiDue > 0)
    allSlices.push({ label: 'EMIs', value: emiDue, color: '#64748b' });
  if (moneyIn > 0 && freeMonth > 0)
    allSlices.push({ label: 'Balance', value: freeMonth, color: '#16a34a' });
  if (monthGoalAdd > 0)
    allSlices.push({
      label: 'Goals',
      value: monthGoalAdd,
      color: '#22c55e',
    });
  if (estMonth < 0)
    allSlices.push({
      label: 'Deficit',
      value: -estMonth,
      color: '#dc2626',
    });

  const views: Record<View, { slices: Slice[]; center: string }> = {
    all: {
      slices: allSlices,
      center: rate !== null ? `${rate.toFixed(0)}% saved` : 'This month',
    },
    spent: {
      slices: spentSlices,
      center: fmtCompact(moneyOut, c),
    },
    emis: { slices: emiSlices, center: `${fmtCompact(emiDue, c)} due` },
    income: {
      slices: incomeSlices,
      center: fmtCompact(moneyIn, c),
    },
    savings: {
      slices: savingsSlices,
      center: fmtCompact(monthGoalAdd + Math.max(freeMonth, 0), c),
    },
  };

  const current = views[view];

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const toggle = (v: View) => setView((prev) => (prev === v ? 'all' : v));

  // 6-month trend — stacked: savings (top) + EMIs + spent (bottom)
  const trend = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) =>
        shiftMonth(month, i - 5)
      ).map((k) => {
        const sp = expenses
          .filter((e) => monthKey(e.date) === k)
          .reduce((a, e) => a + e.amount, 0);
        const em = emiForMonth(k, emis);
        const inc = incomeForMonth(k, incomes);
        const lO = lentOutMonth(k, lents);
        const bO = borrOutMonth(k, lents);
        const bI = borrInMonth(k, lents);
        const lI = lentInMonth(k, lents);
        const inM = inc + bI + lI; // gross money in
        const outM = sp + lO + bO; // gross money out (excl EMIs)
        const sv = Math.max(inM - outM - em - goalAddIn(k), 0);
        const def = Math.max(outM + em - inM, 0);
        return {
          k,
          total: outM + em + sv + def,
          inc,
          inM,
          lI,
          bI,
          lO,
          bO,
          def,
          sv,
          // render order top → bottom
          segs: [
            def > 0
              ? { label: 'Deficit', value: def, color: '#dc2626' }
              : { label: 'Balance', value: sv, color: '#16a34a' },
            { label: 'EMIs', value: em, color: '#64748b' },
            { label: 'Expenses', value: outM, color: '#0d9488' },
          ],
        };
      }),
    [expenses, incomes, emis, lents, month, goalAddIn]
  );
  const tMax = Math.max(...trend.map((t) => t.total), 1);

  // daily view — per-day spend bars for the picked month
  const dimD = daysInMonth(dailyMonth);
  const todayD =
    dailyMonth === month ? new Date().getDate() : dimD + 1;
  const daily = useMemo(
    () =>
      Array.from({ length: dimD }, (_, d) =>
        expenses
          .filter(
            (e) =>
              e.date ===
              `${dailyMonth}-${String(d + 1).padStart(2, '0')}`
          )
          .reduce((a, e) => a + e.amount, 0)
      ),
    [expenses, dailyMonth, dimD]
  );
  const dailyMax = Math.max(...daily, 1);

  const SERIES = [
    { label: 'Expenses', color: '#0d9488' },
    { label: 'EMIs', color: '#64748b' },
    { label: 'Balance', color: '#16a34a' },
    { label: 'Income', color: '#2563eb' },
  ];
  const SEL_LABEL: Record<string, string> = {
    spent: 'Expenses',
    emis: 'EMIs',
    savings: 'Balance',
    income: 'Income',
  };
  const SEL_COLOR: Record<string, string> = {
    spent: '#0d9488',
    emis: '#64748b',
    savings: '#16a34a',
    income: '#2563eb',
  };

  // drill-down: split the selected metric into its donut segments per month
  let drill: { label: string; color: string; vals: number[] }[] = [];
  if (view !== 'all') {
    const vals = new Map<string, number[]>();
    const totals = new Map<string, number>();
    const add = (label: string, i: number, v: number) => {
      if (v <= 0) return;
      const arr = vals.get(label) ?? Array(6).fill(0);
      arr[i] += v;
      vals.set(label, arr);
      totals.set(label, (totals.get(label) ?? 0) + v);
    };
    trend.forEach((t, i) => {
      if (view === 'spent') {
        expenses
          .filter((e) => monthKey(e.date) === t.k)
          .forEach((e) => add(e.category, i, e.amount));
        add('Lent', i, t.lO);
        add('Borrow repaid', i, t.bO);
      }
      else if (view === 'emis')
        emis
          .filter((e) => emiDueInMonth(e, t.k))
          .forEach((e) => add(e.name, i, e.amount));
      else if (view === 'income') {
        const incs = incomes.filter((x) => monthKey(x.date) === t.k);
        if (incs.length) incs.forEach((x) => add(x.source, i, x.amount));
        else add('Default income', i, t.inc);
        add('Borrowed', i, t.bI);
        add('Lent back', i, t.lI);
      } else {
        goals.forEach((g) =>
          (g.history ?? [])
            .filter((h) => monthKey(h.date) === t.k)
            .forEach((h) => add(g.name, i, h.amount))
        );
        add('Balance', i, t.sv);
      }
    });
    const sliceColor = new Map(current.slices.map((s) => [s.label, s.color]));
    const ranked = [...totals.keys()].sort(
      (a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0)
    );
    drill = ranked.slice(0, 5).map((label, i) => ({
      label,
      color: sliceColor.get(label) ?? PALETTE[i % PALETTE.length],
      vals: vals.get(label)!,
    }));
    if (ranked.length > 5) {
      const other: number[] = Array(6).fill(0);
      ranked.slice(5).forEach((l) =>
        vals.get(l)!.forEach((v, i) => (other[i] += v))
      );
      drill.push({ label: 'Other', color: '#94a3b8', vals: other });
    }
    if (!drill.length)
      drill = [
        {
          label: SEL_LABEL[view],
          color: SEL_COLOR[view],
          vals: trend.map(
            (t) =>
              (view === 'income'
                ? t.inM
                : (t.segs.find((s) => s.label === SEL_LABEL[view])?.value ?? 0))
          ),
        },
      ];
  }

  const hasDef = trend.some((t) => t.def > 0);
  const allSeries = [
    ...SERIES.map((s) => ({
      ...s,
      vals: trend.map((t) =>
        s.label === 'Income'
          ? t.inM
          : (t.segs.find((g) => g.label === s.label)?.value ?? 0)
      ),
    })),
    ...(hasDef
      ? [
          {
            label: 'Deficit',
            color: '#dc2626',
            vals: trend.map((t) => t.def),
          },
        ]
      : []),
  ];
  const chartSeries = view === 'all' ? allSeries : drill;
  const dMax = Math.max(
    ...trend.map((_, i) => drill.reduce((a, d) => a + d.vals[i], 0)),
    1
  );
  const lineMax = Math.max(
    ...chartSeries.flatMap((s) => s.vals),
    1
  );
  const linePts = chartSeries.map((s) =>
    s.vals.map((v, i) => ({
      x: 20 + i * (260 / (trend.length - 1)),
      y: 100 - (v / lineMax) * 90,
      v,
    }))
  );

  const applyPlan = (name: string, amt: number) => {
    const entry = {
      date: todayISO(),
      amount: amt,
      note: 'Suggested split',
    };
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
        targetAmount: 0, // no target — just accumulate
        savedAmount: amt,
        history: [entry],
      });
    setApplied((xs) => [...xs, name]);
  };

  // savings stat footer — one point per line, ledger-style
  const savingsSubs: ReactNode[] = [];
  if (momDelta !== null)
    savingsSubs.push(
      <span
        key="mom"
        style={{ color: momDelta >= 0 ? 'var(--good)' : 'var(--danger)' }}
      >
        {momDelta >= 0 ? '▲' : '▼'}
        {fmtCompact(Math.abs(momDelta), c)} vs {monthShort(prev)}
      </span>
    );
  const goalLine =
    monthGoalNeed > 0 ? (
      monthGoalMet ? (
        <span style={{ color: 'var(--good)' }}>🎉 Month goal met</span>
      ) : (
        `${Math.floor((monthGoalAdd / monthGoalNeed) * 100)}% of month goal`
      )
    ) : monthGoalAdd > 0 ? (
      `+${fmtCompact(monthGoalAdd, c)} to goals`
    ) : null;
  if (freeMonth < 0) {
    savingsSubs.push(`${fmtCompact(-freeMonth, c)} over budget`);
    if (goalLine) savingsSubs.push(goalLine);
  } else if (goalLine) savingsSubs.push(goalLine);
  else if (rate !== null)
    savingsSubs.push(`${rate.toFixed(0)}% saved`);

  const statBtn = (
    v: View,
    label: string,
    value: ReactNode,
    cls = ''
  ) => (
    <button
      className={`card stat stat-btn${view === v ? ' stat-active' : ''}${cls}`}
      style={{ borderLeft: `3px solid ${SEL_COLOR[v]}` }}
      onClick={() => toggle(v)}
    >
      <span className="stat-label" style={{ color: SEL_COLOR[v] }}>
        {label}
      </span>
      <span className="stat-value">{value}</span>
    </button>
  );

  return (
    <>
      <div className="greet-row">
        <h2 className="page-title">{greeting}</h2>
        <span className="greet-right">
          {noSpend.n >= 2 && (
            <span
              className="badge"
              title={`Best streak: ${noSpend.best} days`}
            >
              🚫💸 {noSpend.n}d no-spend
            </span>
          )}
          <span className="muted sub-title">
            {monthShort(month)} overview
          </span>
        </span>
      </div>

      {partyGoals.length > 0 && (
        <div className="card goal-party">
          <div className="confetti" aria-hidden>
            {Array.from({ length: 18 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: `${(i * 53) % 97}%`,
                  background: PALETTE[i % PALETTE.length],
                  animationDelay: `${(i % 6) * 0.15}s`,
                  animationDuration: `${1.8 + (i % 4) * 0.35}s`,
                }}
              />
            ))}
          </div>
          🎉 {partyGoals.map((g) => g.name).join(' + ')} — target
          smashed!
        </div>
      )}

      <div className="stats">
        {statBtn(
          'income',
          `${monthShort(month)} Income`,
          <>
            {moneyIn > 0
              ? fmtMoney(moneyIn, c)
              : '—'}
            {monthInc.length > 0 && (
              <small className="stat-sub">
                <span className="stat-line">
                  · {monthInc.length} entr
                  {monthInc.length === 1 ? 'y' : 'ies'}
                </span>
              </small>
            )}
            {borrIn > 0 && (
              <small
                className="stat-sub stat-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLedger('borrow');
                }}
              >
                <span className="stat-line">
                  · +{fmtCompact(borrIn, c)} borrowed ›
                </span>
              </small>
            )}
            {lentIn > 0 && (
              <small
                className="stat-sub stat-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLedger('lent');
                }}
              >
                <span className="stat-line">
                  · +{fmtCompact(lentIn, c)} lent back ›
                </span>
              </small>
            )}
          </>
        )}
        {statBtn(
          'spent',
          `${monthShort(month)} Expenses`,
          <>
            {fmtMoney(moneyOut, c)}
            {lentOut > 0 && (
              <small
                className="stat-sub stat-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLedger('lent');
                }}
              >
                <span className="stat-line">
                  · +{fmtCompact(lentOut, c)} lent out ›
                </span>
              </small>
            )}
            {borrOut > 0 && (
              <small
                className="stat-sub stat-link"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLedger('borrow');
                }}
              >
                <span className="stat-line">
                  · +{fmtCompact(borrOut, c)} borrow repaid ›
                </span>
              </small>
            )}
          </>
        )}
        {statBtn(
          'emis',
          `${monthShort(month)} EMI Paid`,
          <>
            {fmtMoney(emiDue, c)}
            {emiTotal - emiDue > 0 && (
              <small className="stat-sub">
                <span className="stat-line">
                  · +{fmtCompact(emiTotal - emiDue, c)} pending
                </span>
                <span className="stat-line">
                  · {fmtCompact(emiTotal, c)}/mo
                </span>
              </small>
            )}
          </>
        )}
        {statBtn(
          'savings',
          `${monthShort(month)} Balance`,
          <span
            style={{
              color: freeMonth < 0 ? 'var(--danger)' : 'var(--good)',
            }}
          >
            {moneyIn ? fmtMoney(freeMonth, c) : '—'}
            <small className="stat-sub">
              {savingsSubs.map((s, i) => (
                <span key={i} className="stat-line">
                  · {s}
                </span>
              ))}
            </small>
          </span>,
          monthGoalMet ? ' goal-met' : ''
        )}
      </div>

      {moneyIn > 0 &&
        (() => {
          const daysLeft =
            daysInMonth(month) - new Date().getDate() + 1;
          const perDay = Math.max(
            0,
            Math.floor(freeMonth / daysLeft)
          );
          // vs a day's fair share of income: very low → red,
          // near the line → green, comfortably above → blue
          const dayShare = moneyIn / daysInMonth(month);
          const tone =
            perDay < dayShare * 0.5
              ? 'var(--danger)'
              : perDay < dayShare * 1.5
                ? 'var(--good)'
                : '#2563eb';
          return (
            <div
              className="card safe-strip"
              style={{ borderLeft: `3px solid ${tone}` }}
            >
              <span className="stat-label">Safe to spend</span>
              <strong className="safe-amt" style={{ color: tone }}>
                {fmtMoney(perDay, c)}/day
              </strong>
              <span className="muted small">
                {freeMonth > 0
                  ? `${daysLeft}d left in ${monthShort(month)} · ${fmtCompact(Math.max(freeEst, 0), c)} all-time`
                  : `over budget by ${fmtMoney(-freeMonth, c)} · ${daysLeft}d left`}
                {streak >= 3 && ` · 🔥 ${streak}d under budget`}
              </span>
            </div>
          );
        })()}

      <div className="card">
        <div className="chart-head">
          <h3>
            {view === 'all'
              ? monthLabel(month)
              : VIEW_META[view].title}
          </h3>
          {view !== 'all' && (
            <button className="btn mini" onClick={() => setView('all')}>
              ‹ Overview
            </button>
          )}
        </div>
        {current.slices.length === 0 ? (
          <p className="muted">
            {view === 'emis' && activeEmis.length > 0
              ? 'No EMI debited yet this month.'
              : VIEW_META[view].empty}
          </p>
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
                  <span className="legend-amt">{fmtMoney(sl.value, c)}</span>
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
            {(['bar', 'line', 'daily'] as const).map((t) => (
              <button
                key={t}
                className={chartType === t ? 'ct-btn active' : 'ct-btn'}
                onClick={() => setChartType(t)}
              >
                {t === 'bar' ? 'Bars' : t === 'line' ? 'Line' : 'Daily'}
              </button>
            ))}
          </div>
        </div>
        {chartType === 'bar' ? (
          <div className="trend">
            {trend.map((t, ti) => {
              const colSegs =
                view === 'all'
                  ? t.segs
                  : [...drill]
                      .reverse()
                      .map((d) => ({
                        label: d.label,
                        value: d.vals[ti],
                        color: d.color,
                      }));
              const colTotal = colSegs.reduce((a, s) => a + s.value, 0);
              const colMax = view === 'all' ? tMax : dMax;
              const topIdx = colSegs.findIndex((s) => s.value > 0);
              return (
                <div className="trend-col" key={t.k}>
                  <span className="trend-amt">
                    {colTotal > 0 ? fmtCompact(colTotal, c) : ''}
                  </span>
                  <div className="trend-bar-wrap">
                    <div className="trend-stack">
                      {colSegs.map(
                        (s, i) =>
                          s.value > 0 && (
                            <div
                              key={s.label}
                              className="trend-seg"
                              title={`${s.label}: ${fmtCompact(s.value, c)}`}
                              style={{
                                height: `${(s.value / colMax) * 100}%`,
                                background:
                                  t.k === month && s.label === 'Expenses'
                                    ? 'var(--teal-dark)'
                                    : s.color,
                                borderRadius:
                                  i === topIdx ? '6px 6px 0 0' : undefined,
                              }}
                            >
                              {(s.value / colMax) * 100 >= 9 && (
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
        ) : chartType === 'daily' ? (
          <div className="daily-wrap">
            {(() => {
              const step = 260 / Math.max(dimD - 1, 1);
              const pts = daily.map((v, i) => ({
                x: 20 + i * step,
                y: 100 - (v / dailyMax) * 90,
                v,
                d: i + 1,
              }));
              const peak = pts.reduce(
                (m, p) => (p.v > m.v ? p : m),
                pts[0]
              );
              // benchmark: that month's income per day (the "line")
              const benchD =
                incomeForMonth(dailyMonth, incomes) / dimD;
              const benchY = Math.max(
                10,
                100 - (benchD / dailyMax) * 90
              );
              return (
                <svg viewBox="0 0 300 112" className="linechart daily-chart">
                  {benchD > 0 && (
                    <g>
                      <line
                        x1="14"
                        x2="292"
                        y1={benchY}
                        y2={benchY}
                        stroke="#94a3b8"
                        strokeWidth="1.2"
                        strokeDasharray="4 3"
                      />
                      <text
                        x="292"
                        y={benchY - 3}
                        textAnchor="end"
                        className="line-val"
                      >
                        {fmtCompact(benchD, c)}/day
                      </text>
                    </g>
                  )}
                  <polyline
                    fill="none"
                    stroke="#0d9488"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                  {peak.v > 0 && (
                    <text
                      x={peak.x}
                      y={Math.max(peak.y - 7, 8)}
                      textAnchor="middle"
                      className="line-val"
                    >
                      {fmtCompact(peak.v, c)}
                    </text>
                  )}
                  {pts.map((p) => (
                    <circle
                      key={p.d}
                      cx={p.x}
                      cy={p.y}
                      r="2.4"
                      style={{
                        fill: p.d > todayD ? 'var(--track)' : 'var(--card)',
                      }}
                      stroke="#0d9488"
                      strokeWidth="1.5"
                    >
                      <title>{`${monthShort(dailyMonth)} ${p.d}: ${fmtMoney(p.v, c)}`}</title>
                    </circle>
                  ))}
                </svg>
              );
            })()}
            <div className="daily-days">
              {daily.map((_, d) => (
                <span key={d} className="daily-day">
                  {d === 0 || (d + 1) % 5 === 0 || d === dimD - 1
                    ? d + 1
                    : ''}
                </span>
              ))}
            </div>
            <div className="daily-months">
              {trend.map((t) => (
                <button
                  key={t.k}
                  className={
                    dailyMonth === t.k ? 'ct-btn active' : 'ct-btn'
                  }
                  onClick={() => setDailyMonth(t.k)}
                >
                  {monthShort(t.k)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="trend-line-wrap">
            <svg viewBox="0 0 300 112" className="linechart">
              {linePts.map((pts, si) => (
                <g key={chartSeries[si].label}>
                  <polyline
                    fill="none"
                    stroke={chartSeries[si].color}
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
                        style={{ fill: 'var(--card)' }}
                        stroke={chartSeries[si].color}
                        strokeWidth="2"
                      >
                        <title>
                          {`${chartSeries[si].label} ${monthShort(trend[i].k)}: ${fmtCompact(p.v, c)}`}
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
        {chartType !== 'daily' && (
          <div className="trend-legend">
            {(view === 'all' ? chartSeries : drill).map((l) => (
              <span key={l.label}>
                <span className="dot" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Needs attention</h3>
        {dueSoon.length === 0 && reminders.length === 0 && (
          <p className="muted">Nothing pending — all clear.</p>
        )}
        {dueSoon.map((it, i) => (
          <div
            className="row row-link"
            key={`${it.label}-${i}`}
            onClick={() => onOpenDue(it.go)}
          >
            <div className="row-main">
              <span className="row-note">
                {it.label}{' '}
                <small className={it.late ? 'due-late' : 'muted'}>
                  · {it.when}
                </small>
              </span>
            </div>
            {it.snooze && (
              <button
                className="btn mini"
                title="Remind at the next follow-up cycle"
                onClick={(e) => {
                  e.stopPropagation();
                  updateLent(it.snooze!.id, {
                    snoozeCycle: it.snooze!.cycle,
                  });
                }}
              >
                🕕 Later
              </button>
            )}
            <span className="amt amt-go">
              {fmtCompact(it.amt, c)} ›
            </span>
          </div>
        ))}
        {[...reminders]
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((r) => {
            const d = daysUntil(r.date);
            const when =
              d === 0
                ? 'today'
                : d === 1
                  ? 'tomorrow'
                  : d > 1
                    ? `in ${d}d`
                    : `${-d}d ago`;
            return (
              <div className="row" key={r.id}>
                <div className="row-main">
                  <span className="row-note">
                    {r.note}{' '}
                    <small className={d < 0 ? 'due-late' : 'muted'}>
                      · {when}
                    </small>
                  </span>
                </div>
                <button
                  className="btn icon"
                  aria-label="Dismiss reminder"
                  onClick={() => deleteReminder(r.id)}
                >
                  ×
                </button>
              </div>
            );
          })}
        <div className="rem-bar">
          <input
            type="date"
            aria-label="Reminder date"
            value={remDate}
            onChange={(e) => setRemDate(e.target.value)}
          />
          <input
            type="text"
            placeholder="Remind me to…"
            value={remNote}
            onChange={(e) => setRemNote(e.target.value)}
          />
          <button
            className="btn mini"
            disabled={!remNote.trim()}
            onClick={() => {
              addReminder({
                date: remDate || todayISO(),
                note: remNote.trim(),
              });
              setRemNote('');
            }}
          >
            + Add
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Where to control</h3>
        {income > 0 && freeMonth > 0 && (
          <div className="plan">
            <p className="muted small">
              Suggested split of this month's {fmtMoney(freeMonth, c)} leftover:
            </p>
            {SAVINGS_PLAN.map((p) => {
              const amt = Math.round((freeMonth * p.pct) / 100);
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
