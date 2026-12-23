import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BudgetData } from './types';
import {
  currentMonthKey,
  dayOrdinal,
  emiForMonth,
  incomeForMonth,
  monthLabel,
  monthShort,
  monthsUntil,
  borrInMonth,
  borrOutMonth,
  lentInMonth,
  lentOutMonth,
  netBorrMonth,
  netLentMonth,
  ordinalNum,
} from './utils';

const TEAL: [number, number, number] = [13, 148, 136];
const INK: [number, number, number] = [15, 23, 42];

/** All records as one flat CSV — spreadsheet-friendly. Columns:
    type,date,name,note,mode,amount */
export function downloadCsv(data: BudgetData): void {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows: (string | number)[][] = [
    ['type', 'date', 'name', 'note', 'mode', 'amount'],
  ];
  for (const i of data.incomes)
    rows.push(['income', i.date, i.source, '', '', i.amount]);
  for (const e of data.expenses)
    rows.push(['expense', e.date, e.category, e.note, '', e.amount]);
  for (const e of data.emis)
    rows.push([
      'emi',
      e.date,
      e.name,
      `monthly${e.endDate ? ` · ends ${e.endDate}` : ''}`,
      '',
      e.amount,
    ]);
  for (const l of data.lents ?? []) {
    rows.push([
      l.borrowed ? 'borrow' : 'lent',
      l.date,
      l.person,
      l.note + (l.rate ? ` @${l.rate}%/yr` : ''),
      l.mode ?? '',
      l.amount,
    ]);
    for (const r of l.repaid)
      rows.push([
        l.borrowed ? 'borrow-repayment' : 'lent-repayment',
        r.date,
        l.person,
        r.note ?? '',
        r.mode ?? '',
        r.amount,
      ]);
  }
  for (const g of data.goals) {
    const hist = g.history ?? [];
    if (!hist.length && g.savedAmount > 0)
      rows.push(['saving', '', g.name, 'balance', '', g.savedAmount]);
    for (const h of hist)
      rows.push(['saving', h.date, g.name, h.note ?? '', '', h.amount]);
  }
  for (const r of data.recurring)
    rows.push([
      'recurring',
      '',
      r.label,
      `${r.kind} · every ${ordinalNum(r.dayOfMonth)}${r.note ? ` · ${r.note}` : ''}`,
      '',
      r.amount,
    ]);
  const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mybudget-export-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// jsPDF's built-in fonts can't render some currency glyphs (₹, €…)
const CURRENCY_CODE: Record<string, string> = {
  '₹': 'Rs ',
  '€': 'EUR ',
  '¥': 'JPY ',
  'د.إ': 'AED ',
  'RM': 'RM ',
};

function pdfMoney(n: number, currency: string): string {
  const safe = [...currency].every((ch) => ch.charCodeAt(0) <= 0x7f)
    ? currency
    : (CURRENCY_CODE[currency] ?? '');
  const str = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(n));
  return `${safe}${str}`;
}

export function goalLedgerPdf(
  goal: { name: string; savedAmount: number; targetAmount: number; deadline?: string; account?: string; history?: { date: string; amount: number; note?: string }[] },
  currency: string
): void {
  const doc = new jsPDF();
  const m = (n: number) => pdfMoney(n, currency);
  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text(`${goal.name} — Contribution Ledger`, 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(
    `Saved ${m(goal.savedAmount)}` +
      (goal.targetAmount > 0 ? ` of ${m(goal.targetAmount)}` : '') +
      (goal.deadline ? `  ·  deadline ${goal.deadline}` : '') +
      (goal.account ? `  ·  parked in ${goal.account}` : ''),
    14,
    26
  );
  const hist = [...(goal.history ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  autoTable(doc, {
    startY: 32,
    head: [['Date', 'Amount', 'Remarks']],
    body: hist.map((h) => [h.date, m(h.amount), h.note ?? '—']),
    foot: [['Total', m(hist.reduce((a, h) => a + h.amount, 0)), '']],
    styles: { fontSize: 9 },
    headStyles: { fillColor: TEAL },
    footStyles: { fillColor: [238, 242, 247], textColor: INK, fontStyle: 'bold' },
  });
  doc.save(
    `${goal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-ledger.pdf`
  );
}

export function downloadLedgerPdf(
  data: BudgetData,
  scope: 'month' | 'year' = 'month'
): void {
  const doc = new jsPDF();
  const c = data.settings.currency;
  const m = (n: number) => pdfMoney(n, c);
  const cur = currentMonthKey();
  const year = cur.slice(0, 4);
  const inPeriod = (iso: string) =>
    scope === 'month' ? iso.startsWith(cur) : iso.startsWith(year);
  const periodLabel = scope === 'month' ? monthLabel(cur) : year;

  const incomes = data.incomes.filter((i) => inPeriod(i.date));
  const expenses = data.expenses.filter((e) => inPeriod(e.date));
  const spent = expenses.reduce((a, e) => a + e.amount, 0);
  let income: number;
  let emiPaid: number;
  let lentNet = 0;
  let borrNet = 0;
  if (scope === 'month') {
    income = incomeForMonth(cur, data.incomes);
    emiPaid = emiForMonth(cur, data.emis);
    lentNet = netLentMonth(cur, data.lents ?? []);
    borrNet = netBorrMonth(cur, data.lents ?? []);
  } else {
    const elapsed = Number(cur.slice(5, 7)); // months elapsed this year
    income = incomes.reduce((a, i) => a + i.amount, 0);
    emiPaid = 0;
    for (let mm = 1; mm <= elapsed; mm++) {
      const k = `${year}-${String(mm).padStart(2, '0')}`;
      emiPaid += emiForMonth(k, data.emis);
      lentNet += netLentMonth(k, data.lents ?? []);
      borrNet += netBorrMonth(k, data.lents ?? []);
    }
  }
  const est = income + borrNet - spent - lentNet - emiPaid;

  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text(`My Budget — ${scope === 'month' ? 'Monthly' : 'Yearly'} Ledger`, 14, 18);
  doc.setFontSize(10);
  doc.setTextColor(110);
  doc.text(
    `Generated ${new Date().toLocaleDateString()} · ${periodLabel}`,
    14,
    25
  );

  autoTable(doc, {
    startY: 32,
    head: [
      [`Income (${periodLabel})`, 'Expenses', 'EMIs', 'Savings'],
    ],
    body: [
      [m(income + borrNet), m(spent + lentNet), m(emiPaid), m(est)],
    ],
    theme: 'grid',
    headStyles: { fillColor: TEAL },
  });

  const finalY = () =>
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY;

  let y = finalY() + 10;
  const section = (title: string) => {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(13);
    doc.setTextColor(...INK);
    doc.text(title, 14, y);
    y += 4;
  };
  const table = (head: string[], body: string[][]) => {
    autoTable(doc, {
      startY: y,
      head: [head],
      body: body.length ? body : [['—', '', '']],
      theme: 'striped',
      headStyles: { fillColor: TEAL },
      styles: { fontSize: 9 },
    });
    y = finalY() + 10;
  };

  if (scope === 'year') {
    section('Monthly breakdown');
    const curMonth = Number(cur.slice(5, 7));
    const rows: string[][] = [];
    for (let mm = 1; mm <= curMonth; mm++) {
      const k = `${year}-${String(mm).padStart(2, '0')}`;
      const e = data.expenses
        .filter((x) => x.date.startsWith(k))
        .reduce((a, x) => a + x.amount, 0);
      const inc =
        incomeForMonth(k, data.incomes) +
        borrInMonth(k, data.lents ?? []) +
        lentInMonth(k, data.lents ?? []);
      const em = emiForMonth(k, data.emis);
      const out =
        e +
        lentOutMonth(k, data.lents ?? []) +
        borrOutMonth(k, data.lents ?? []);
      const sv = inc - out - em;
      rows.push([monthShort(k), m(inc), m(out), m(em), m(sv)]);
    }
    table(['Month', 'Income', 'Expenses', 'EMIs', 'Savings'], rows);
  }

  section(scope === 'month' ? 'Income' : 'Income (year)');
  table(
    ['Date', 'Source', 'Amount'],
    incomes
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((i) => [i.date, i.source, m(i.amount)])
  );

  section(scope === 'month' ? 'Expenses' : 'Expenses (year)');
  table(
    ['Date', 'Category', 'Note', 'Amount'],
    expenses
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => [e.date, e.category, e.note, m(e.amount)])
  );

  section('EMIs & loans');
  table(
    ['Name', 'Monthly', 'Debit day', 'Ends', 'Remaining'],
    [...data.emis]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => [
        e.name,
        `${m(e.amount)}/mo`,
        `the ${dayOrdinal(e.date)}`,
        e.endDate ? monthLabel(e.endDate.slice(0, 7)) : 'Ongoing',
        e.endDate ? m(e.amount * monthsUntil(e.endDate)) : '—',
      ])
  );

  section('Savings');
  table(
    ['Name', 'Saved', 'Target', 'Progress', 'Deadline'],
    data.goals.map((g) => [
      g.name,
      m(g.savedAmount),
      m(g.targetAmount),
      g.targetAmount > 0
        ? `${Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100))}%`
        : '—',
      g.deadline ? monthLabel(g.deadline.slice(0, 7)) : '—',
    ])
  );

  const lentOut = (data.lents ?? []).filter((l) => !l.borrowed);
  if (lentOut.length) {
    section('Money lent');
    table(
      ['Person', 'Lent', 'Repaid', 'Pending', 'On'],
      lentOut.map((l) => {
        const repaid = l.repaid.reduce((a, r) => a + r.amount, 0);
        return [
          l.person,
          m(l.amount),
          m(repaid),
          m(l.amount - repaid),
          l.date,
        ];
      })
    );
  }

  const borrowed = (data.lents ?? []).filter((l) => l.borrowed);
  if (borrowed.length) {
    section('Money borrowed');
    table(
      ['Person', 'Borrowed', 'Repaid', 'Pending', 'On'],
      borrowed.map((l) => {
        const repaid = l.repaid.reduce((a, r) => a + r.amount, 0);
        return [
          l.person,
          m(l.amount),
          m(repaid),
          m(l.amount - repaid),
          l.date,
        ];
      })
    );
  }

  if (data.recurring.length) {
    section('Repeating entries');
    table(
      ['Type', 'Label', 'Amount', 'Repeats'],
      data.recurring.map((r) => [
        r.kind === 'income' ? 'Income' : 'Expense',
        r.label + (r.note ? ` — ${r.note}` : ''),
        `${m(r.amount)}/mo`,
        `the ${ordinalNum(r.dayOfMonth)}`,
      ])
    );
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(`Page ${p} of ${pages}`, 196, 290, { align: 'right' });
  }

  doc.save(
    `mybudget-${scope === 'month' ? `monthly-ledger-${cur}` : `yearly-ledger-${year}`}.pdf`
  );
}
