import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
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
  date?: string; // ISO yyyy-mm-dd — drill to a day's entries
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
  const [selMonth, setSelMonth] = useState<string | null>(null);
  const [selSlice, setSelSlice] = useState<string | null>(null);
  const [chartType, setChartType] = useState<'bar' | 'line' | 'daily'>(
    'bar'
  );
  const [dailyMonth, setDailyMonth] = useState(currentMonthKey());
  const [applied, setApplied] = useState<string[]>([]);
  const [remDate, setRemDate] = useState(todayISO());
  const [remNote, setRemNote] = useState('');
  const [remOpen, setRemOpen] = useState(false);
  const c = settings.currency;
  const month = currentMonthKey();
  // donut shows the picked trend month; null → default current month
  const donutMonth = selMonth ?? month;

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
  // today's spend is still incomplete so it can't break the streak;
  // `over` counts the days that blew the share (the "fiery" ones)
  const streak = useMemo(() => {
    if (moneyIn <= 0) return { n: 0, over: 0 };
    const share = moneyIn / daysInMonth(month);
    const byDay = new Map<string, number>();
    for (const e of monthExp) {
      if (e.note === 'EMI') continue; // EMI debits would break it unfairly
      byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.amount);
    }
    let n = 0,
      over = 0,
      broke = false;
    for (let d = new Date().getDate() - 1; d >= 1; d--) {
      const iso = `${month}-${String(d).padStart(2, '0')}`;
      if ((byDay.get(iso) ?? 0) > share) {
        over++;
        broke = true;
      } else if (!broke) n++;
    }
    return { n, over };
  }, [monthExp, moneyIn, month]);

  // budget pacing — categories spending ahead of the month's clock
  const pacing = useMemo(() => {
    const out: {
      cat: string;
      spent: number;
      limit: number;
      pct: number;
      over: boolean;
    }[] = [];
    const elapsed = (new Date().getDate() / daysInMonth(month)) * 100;
    for (const cat of Object.keys(settings.budgets)) {
      const limit = settings.budgets[cat];
      if (!limit) continue;
      const spent = monthExp
        .filter((e) => e.category === cat)
        .reduce((a, e) => a + e.amount, 0);
      const pct = (spent / limit) * 100;
      if (pct >= 100 || pct >= elapsed + 10)
        out.push({ cat, spent, limit, pct, over: pct >= 100 });
    }
    return out.sort((a, b) => b.pct - a.pct);
  }, [settings.budgets, monthExp, month]);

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

  // donut slices for any month — recomputed per picked month so the
  // trend chart can drive which month the donut shows
  const donutFor = (
    mk: string,
    v: View
  ): { slices: Slice[]; center: string } => {
    const ex = expenses.filter((e) => monthKey(e.date) === mk);
    const incs = incomes.filter((i) => monthKey(i.date) === mk);
    const sp = ex.reduce((a, e) => a + e.amount, 0);
    const em = emiForMonth(mk, emis);
    const lI = lentInMonth(mk, lents);
    const lO = lentOutMonth(mk, lents);
    const bI = borrInMonth(mk, lents);
    const bO = borrOutMonth(mk, lents);
    const incomeM = incomeForMonth(mk, incomes);
    const inM = incomeM + bI + lI;
    const outM = sp + lO + bO;
    const estM = inM - outM - em;
    const gAdd = goalAddIn(mk);
    const freeM = estM - gAdd;
    const rateM = inM > 0 ? (estM / inM) * 100 : null;
    const gAddOf = (g: (typeof goals)[number]) =>
      (g.history ?? [])
        .filter((h) => monthKey(h.date) === mk)
        .reduce((a, h) => a + h.amount, 0);

    const catM = new Map<string, number>();
    for (const e of ex)
      catM.set(e.category, (catM.get(e.category) ?? 0) + e.amount);
    const spentS = slice([...catM.entries()]);
    if (lO > 0)
      spentS.push({ label: 'Lent', value: lO, color: '#d97706' });
    if (bO > 0)
      spentS.push({
        label: 'Borrow repaid',
        value: bO,
        color: '#b45309',
      });

    const emiS = emis
      .filter((e) => emiDueInMonth(e, mk))
      .map((e, i) => ({
        label: e.name,
        value: e.amount,
        color: PALETTE[i % PALETTE.length],
      }));

    const srcM = new Map<string, number>();
    for (const i of incs)
      srcM.set(i.source, (srcM.get(i.source) ?? 0) + i.amount);
    const incomeS = incs.length
      ? slice([...srcM.entries()])
      : incomeM > 0
        ? [
            {
              label: 'Default income',
              value: incomeM,
              color: PALETTE[0],
            },
          ]
        : [];
    if (bI > 0)
      incomeS.push({
        label: 'Borrowed',
        value: bI,
        color: '#8b5cf6',
      });
    if (lI > 0)
      incomeS.push({
        label: 'Lent back',
        value: lI,
        color: '#0891b2',
      });

    const savingsS: Slice[] = goals
      .map((g, i) => ({
        label: g.name,
        value: gAddOf(g),
        color: PALETTE[i % PALETTE.length],
      }))
      .filter((sl) => sl.value > 0);
    if (freeM > 0)
      savingsS.push({
        label: 'Balance',
        value: freeM,
        color: '#16a34a',
      });
    if (estM < 0)
      savingsS.push({
        label: 'Deficit',
        value: -estM,
        color: '#dc2626',
      });

    const allS: Slice[] = [];
    if (outM > 0)
      allS.push({
        label: 'Expenses',
        value: outM,
        color: '#0d9488',
      });
    if (em > 0)
      allS.push({ label: 'EMIs', value: em, color: '#64748b' });
    if (inM > 0 && freeM > 0)
      allS.push({
        label: 'Balance',
        value: freeM,
        color: '#16a34a',
      });
    if (gAdd > 0)
      allS.push({ label: 'Goals', value: gAdd, color: '#22c55e' });
    if (estM < 0)
      allS.push({
        label: 'Deficit',
        value: -estM,
        color: '#dc2626',
      });

    const views: Record<View, { slices: Slice[]; center: string }> = {
      all: {
        slices: allS,
        center:
          rateM !== null
            ? `${rateM.toFixed(0)}% saved`
            : monthShort(mk),
      },
      spent: { slices: spentS, center: fmtCompact(outM, c) },
      emis: { slices: emiS, center: `${fmtCompact(em, c)} due` },
      income: { slices: incomeS, center: fmtCompact(inM, c) },
      savings: {
        slices: savingsS,
        center: fmtCompact(gAdd + Math.max(freeM, 0), c),
      },
    };
    return views[v];
  };
  const current = donutFor(donutMonth, view);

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

  // donut ↔ trend: a slice/legend tap drills into that metric (overview)
  // or spotlights that series in the trend (already drilled)
  const SLICE_VIEW: Record<string, View> = {
    Expenses: 'spent',
    EMIs: 'emis',
    Balance: 'savings',
    Goals: 'savings',
    Deficit: 'savings',
    Income: 'income',
  };
  const pickSlice = (label: string) => {
    if (view === 'all') {
      const v = SLICE_VIEW[label];
      if (v) setView(v);
    } else setSelSlice((s) => (s === label ? null : label));
  };
  // drop the spotlight whenever the lens changes
  useEffect(() => setSelSlice(null), [view]);

  const hour = new Date().getHours();
  const userName = settings.name?.trim();
  const greeting =
    `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}${userName ? `, ${userName}` : ''}`;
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
  const benchShare = incomeForMonth(dailyMonth, incomes) / dimD;
  const benchHint = benchShare > 0 && daily.some((v) => v > benchShare);

  // net position — banked balance at every month-end since first data
  const netMonths = useMemo(() => {
    const ks: string[] = [];
    for (let k = firstKey; k <= month; k = shiftMonth(k, 1)) ks.push(k);
    return ks;
  }, [firstKey, month]);
  const netPts = useMemo(
    () =>
      netMonths.map((k) =>
        bankedSavings(expenses, incomes, emis, lents, k)
      ),
    [netMonths, expenses, incomes, emis, lents]
  );
  const netDelta = netPts[netPts.length - 1] - netPts[netPts.length - 2];
  // pace = average month-over-month change → naive 12-mo projection
  const netSlope =
    netPts.reduce(
      (a, v, i) => (i > 0 ? a + (v - netPts[i - 1]) : a),
      0
    ) / Math.max(netPts.length - 1, 1);
  const netProj = netPts[netPts.length - 1] + netSlope * 12;
  const projKey = shiftMonth(month, 12);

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
                {streak.over > 0
                  ? ` · 🔥 ${streak.over}d over budget`
                  : streak.n >= 3
                    ? ` · ✨ ${streak.n}d under budget`
                    : ''}
              </span>
            </div>
          );
        })()}

      <div className="stats">
        {statBtn(
          'income',
          `${monthShort(month)} Income`,
          <>
            {moneyIn > 0
              ? fmtMoney(moneyIn, c)
              : '—'}
            {view === 'income' && (
              <>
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
          </>
        )}
        {statBtn(
          'spent',
          `${monthShort(month)} Expenses`,
          <>
            {fmtMoney(moneyOut, c)}
            {view === 'spent' && (
              <>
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
          </>
        )}
        {statBtn(
          'emis',
          `${monthShort(month)} EMI Paid`,
          <>
            {fmtMoney(emiDue, c)}
            {view === 'emis' && emiTotal - emiDue > 0 && (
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
            {view === 'savings' && (
              <small className="stat-sub">
                {savingsSubs.map((s, i) => (
                  <span key={i} className="stat-line">
                    · {s}
                  </span>
                ))}
              </small>
            )}
          </span>,
          monthGoalMet ? ' goal-met' : ''
        )}
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>
            {view === 'all'
              ? monthLabel(donutMonth)
              : `${VIEW_META[view].title} · ${monthShort(donutMonth)}`}
          </h3>
          <div className="chart-head-btns">
            {(selMonth !== null || selSlice !== null) && (
              <button
                className="btn mini"
                title="Back to the current month"
                onClick={() => {
                  setSelMonth(null);
                  setSelSlice(null);
                }}
              >
                ‹ {monthShort(month)}
              </button>
            )}
            {view !== 'all' && (
              <button
                className="btn mini"
                onClick={() => setView('all')}
              >
                ‹ Overview
              </button>
            )}
          </div>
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
              selected={selSlice}
              onSliceClick={pickSlice}
            />
            <ul className="legend">
              {current.slices.map((sl) => (
                <li
                  key={sl.label}
                  className={selSlice === sl.label ? 'sel' : undefined}
                  title={
                    view === 'all'
                      ? `Show ${sl.label} in the trend`
                      : `Spotlight ${sl.label} in the trend`
                  }
                  onClick={() => pickSlice(sl.label)}
                >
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
          <h3>Needs attention</h3>
          {!remOpen && (
            <button
              className="btn mini"
              title="Add reminder"
              onClick={() => setRemOpen(true)}
            >
              + Reminder
            </button>
          )}
        </div>
        {dueSoon.length === 0 &&
          reminders.length === 0 &&
          pacing.length === 0 && (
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
        {pacing.map((p) => (
          <div
            className="row row-link"
            key={`pace-${p.cat}`}
            title="Open expenses"
            onClick={() => onOpenDue({ tab: 'expenses' })}
          >
            <div className="row-main">
              <span className="row-note">
                {p.cat}{' '}
                <small className={p.over ? 'due-late' : 'muted'}>
                  {p.over
                    ? `· over by ${fmtCompact(p.spent - p.limit, c)}`
                    : `· ${Math.round(p.pct)}% of budget used`}
                </small>
              </span>
            </div>
            <span className="amt amt-go">
              {fmtCompact(p.spent, c)}/{fmtCompact(p.limit, c)} ›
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
        {remOpen && (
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
              autoFocus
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
                setRemOpen(false);
              }}
            >
              + Add
            </button>
            <button
              type="button"
              className="btn icon"
              aria-label="Close reminder form"
              onClick={() => setRemOpen(false)}
            >
              ×
            </button>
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
                <div
                  className={`trend-col${t.k === selMonth ? ' sel' : ''}`}
                  key={t.k}
                  title={`${monthLabel(t.k)} — tap to show in the donut`}
                  onClick={() =>
                    setSelMonth((mk) => (mk === t.k ? null : t.k))
                  }
                >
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
                              onClick={(e) => {
                                e.stopPropagation();
                                if (
                                  selSlice === s.label &&
                                  selMonth === t.k
                                ) {
                                  setSelMonth(null);
                                  setSelSlice(null);
                                } else {
                                  setSelMonth(t.k);
                                  pickSlice(s.label);
                                }
                              }}
                              style={{
                                height: `${(s.value / colMax) * 100}%`,
                                background:
                                  t.k === month && s.label === 'Expenses'
                                    ? 'var(--teal-dark)'
                                    : s.color,
                                borderRadius:
                                  i === topIdx ? '6px 6px 0 0' : undefined,
                                opacity:
                                  selSlice && s.label !== selSlice
                                    ? 0.3
                                    : 1,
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
                  {pts.map((p) => {
                    const over = benchD > 0 && p.v > benchD;
                    const iso = `${dailyMonth}-${String(p.d).padStart(2, '0')}`;
                    return (
                      <circle
                        key={p.d}
                        cx={p.x}
                        cy={p.y}
                        r="2.4"
                        style={{
                          fill: over
                            ? '#dc2626'
                            : p.d > todayD
                              ? 'var(--track)'
                              : 'var(--card)',
                          cursor: 'pointer',
                        }}
                        stroke={over ? '#dc2626' : '#0d9488'}
                        strokeWidth="1.5"
                        onClick={() =>
                          onOpenDue({ tab: 'expenses', date: iso })
                        }
                      >
                        <title>{`${monthShort(dailyMonth)} ${p.d}: ${fmtMoney(p.v, c)}${over ? ' — over budget' : ''}`}</title>
                      </circle>
                    );
                  })}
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
            {benchHint && (
              <p className="muted small daily-hint">
                🔴 day spent over the daily share — tap a dot for the
                amount
              </p>
            )}
            <div className="daily-months">
              {trend.map((t) => (
                <button
                  key={t.k}
                  className={
                    dailyMonth === t.k ? 'ct-btn active' : 'ct-btn'
                  }
                  onClick={() => {
                    setDailyMonth(t.k);
                    setSelMonth(t.k);
                  }}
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
                <g
                  key={chartSeries[si].label}
                  opacity={
                    selSlice && chartSeries[si].label !== selSlice
                      ? 0.25
                      : 1
                  }
                >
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
                        r={trend[i].k === selMonth ? 5 : 3.5}
                        style={{
                          fill: 'var(--card)',
                          cursor: 'pointer',
                        }}
                        stroke={chartSeries[si].color}
                        strokeWidth="2"
                        onClick={() =>
                          setSelMonth((mk) =>
                            mk === trend[i].k ? null : trend[i].k
                          )
                        }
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
                <span
                  key={t.k}
                  className={`trend-label${t.k === selMonth ? ' sel' : ''}`}
                  onClick={() =>
                    setSelMonth((mk) => (mk === t.k ? null : t.k))
                  }
                >
                  {monthShort(t.k)}
                </span>
              ))}
            </div>
          </div>
        )}
        {chartType !== 'daily' && (
          <div className="trend-legend">
            {(view === 'all' ? chartSeries : drill).map((l) => (
              <span
                key={l.label}
                className={selSlice === l.label ? 'sel' : undefined}
                title="Tap to spotlight in the charts"
                onClick={() => pickSlice(l.label)}
              >
                <span className="dot" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="chart-head">
          <h3>Net position</h3>
          <span
            className={`badge ${netDelta < 0 ? 'badge-warn' : ''}`}
            title="Change vs last month"
          >
            {netDelta >= 0 ? '▲' : '▼'}{' '}
            {fmtCompact(Math.abs(netDelta), c)} MoM
          </span>
        </div>
        {(() => {
          const max = Math.max(...netPts, 0);
          const min = Math.min(...netPts, 0);
          const span = Math.max(max - min, 1);
          const step = 272 / Math.max(netPts.length - 1, 1);
          const pts = netPts.map((v, i) => ({
            x: 14 + i * step,
            y: 54 - ((v - min) / span) * 46,
            v,
            k: netMonths[i],
          }));
          const last = pts[pts.length - 1];
          // sparse month labels; year row spans each year's months
          const stepL = Math.ceil(pts.length / 6);
          const lbls = pts.map((p, i) => ({
            p,
            show: i % stepL === 0 || i === pts.length - 1,
          }));
          const yrRuns: { yr: string; count: number }[] = [];
          for (const k of netMonths) {
            const yr = k.slice(0, 4);
            const tail = yrRuns[yrRuns.length - 1];
            if (tail && tail.yr === yr) tail.count++;
            else yrRuns.push({ yr, count: 1 });
          }
          return (
            <div className="networth">
              <svg viewBox="0 0 300 62" className="linechart">
                {min < 0 && (
                  <line
                    x1="14"
                    x2="286"
                    y1={54 - ((0 - min) / span) * 46}
                    y2={54 - ((0 - min) / span) * 46}
                    stroke="#dc2626"
                    strokeWidth="1"
                    strokeDasharray="4 3"
                    opacity="0.5"
                  />
                )}
                <polyline
                  fill="none"
                  stroke="#0d9488"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                />
                {pts.map((p) => (
                  <circle
                    key={p.k}
                    cx={p.x}
                    cy={p.y}
                    r={p.k === selMonth ? 5 : p === last ? 4 : 2.6}
                    style={{ fill: 'var(--card)', cursor: 'pointer' }}
                    stroke={p.v < 0 ? '#dc2626' : '#0d9488'}
                    strokeWidth="2"
                    onClick={() =>
                      setSelMonth((mk) => (mk === p.k ? null : p.k))
                    }
                  >
                    <title>{`${monthShort(p.k)}: ${fmtMoney(p.v, c)} — tap to show in the donut`}</title>
                  </circle>
                ))}
                {last.v !== 0 && (
                  <text
                    x={last.x - 2}
                    y={Math.max(last.y - 7, 9)}
                    textAnchor="end"
                    className="line-val"
                  >
                    {fmtCompact(last.v, c)}
                  </text>
                )}
              </svg>
              <div className="line-labels">
                {lbls.map(({ p, show }) => (
                  <span
                    key={p.k}
                    className={`trend-label${p.k === selMonth ? ' sel' : ''}`}
                    onClick={() =>
                      setSelMonth((mk) => (mk === p.k ? null : p.k))
                    }
                  >
                    {show ? monthShort(p.k) : ''}
                  </span>
                ))}
              </div>
              <div className="line-labels yr-labels">
                {yrRuns.map((r) => (
                  <span
                    key={r.yr}
                    className="trend-label"
                    style={{ flex: r.count, textAlign: 'right' }}
                  >
                    '{r.yr.slice(2)}
                  </span>
                ))}
              </div>
              <div className="networth-foot">
                <span className="stat-value">
                  {fmtMoney(netPts[netPts.length - 1], c)}
                </span>
                <span className="muted small">
                  banked so far — all-time
                  {netSlope > 0
                    ? ` · ▲ ${fmtCompact(netSlope, c)}/mo pace → ${fmtCompact(netProj, c)} by ${monthShort(projKey)} '${projKey.slice(2, 4)}`
                    : netSlope < 0
                      ? ` · ▼ ${fmtCompact(-netSlope, c)}/mo pace → ${fmtCompact(netProj, c)} by ${monthShort(projKey)} '${projKey.slice(2, 4)}`
                      : ''}
                </span>
              </div>
            </div>
          );
        })()}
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
