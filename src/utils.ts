import type { Emi, Expense, Income, Lent } from './types';

export const CATEGORIES = [
  'Rent / Housing',
  'Current / Electricity Bill',
  'Groceries',
  'Dining Out',
  'Petrol / Fuel',
  'Transport',
  'Utilities',
  'Subscriptions',
  'Shopping',
  'Health',
  'Education',
  'Entertainment',
  'Travel',
  'Online paid',
  'Other',
];

export const INCOME_SOURCES = [
  'Salary',
  'Freelance',
  'Business',
  'Interest',
  'Gift',
  'Other',
];

/** Income recorded for a month (Income page entries only). */
export function incomeForMonth(key: string, incomes: Income[]): number {
  return incomes
    .filter((i) => monthKey(i.date) === key)
    .reduce((a, i) => a + i.amount, 0);
}

/** Whether an EMI counts as an expense in month `key`: a past month fully
    (its debit day has passed), the current month only once the debit day
    arrives — earlier if the user marked it paid. */
export function emiDueInMonth(
  e: Emi,
  key: string,
  today = todayISO()
): boolean {
  const cur = currentMonthKey();
  if (monthKey(e.date) > key || (e.endDate && monthKey(e.endDate) < key))
    return false;
  if (e.paidMonths?.includes(key)) return true;
  if (key < cur) return true;
  if (key > cur) return false;
  const due = Math.min(
    new Date(e.date + 'T00:00:00').getDate(),
    daysInMonth(key)
  );
  return Number(today.slice(8, 10)) >= due;
}

/** Total EMI expense for month `key` — see emiDueInMonth. */
export function emiForMonth(
  key: string,
  emis: Emi[],
  today = todayISO()
): number {
  return emis
    .filter((e) => emiDueInMonth(e, key, today))
    .reduce((a, e) => a + e.amount, 0);
}

/** Unspent money banked across all months up to `upTo` (compounds leftover). */
// gross lend/borrow cash flows in month k
// lentOut = money you handed out; lentIn = paid back to you
// borrIn = money you took; borrOut = you repaid
export function lentOutMonth(k: string, lents: Lent[]): number {
  return lents
    .filter((l) => !l.borrowed && monthKey(l.date) === k)
    .reduce((a, l) => a + l.amount, 0);
}
export function lentInMonth(k: string, lents: Lent[]): number {
  return lents
    .filter((l) => !l.borrowed)
    .flatMap((l) => l.repaid)
    .filter((r) => monthKey(r.date) === k)
    .reduce((a, r) => a + r.amount, 0);
}
export function borrInMonth(k: string, lents: Lent[]): number {
  return lents
    .filter((l) => l.borrowed && monthKey(l.date) === k)
    .reduce((a, l) => a + l.amount, 0);
}
export function borrOutMonth(k: string, lents: Lent[]): number {
  return lents
    .filter((l) => l.borrowed)
    .flatMap((l) => l.repaid)
    .filter((r) => monthKey(r.date) === k)
    .reduce((a, r) => a + r.amount, 0);
}

// net money out to lends in month k (given − repaid to you)
export function netLentMonth(k: string, lents: Lent[]): number {
  return lentOutMonth(k, lents) - lentInMonth(k, lents);
}

// net money in from borrows in month k (took − repaid by you)
export function netBorrMonth(k: string, lents: Lent[]): number {
  return borrInMonth(k, lents) - borrOutMonth(k, lents);
}

const DAY_MS = 86_400_000;

/** Whole days elapsed since an ISO date (never negative). */
export function daysSinceISO(iso: string): number {
  return Math.max(
    0,
    Math.floor((Date.now() - new Date(iso + 'T00:00:00').getTime()) / DAY_MS)
  );
}

/** Total repaid on a lend/borrow record (principal + interest). */
export function lentRepaid(l: Lent): number {
  return l.repaid.reduce((a, r) => a + r.amount, 0);
}

/** One repayment's split: how much covered accrued interest
    vs how much reduced principal. */
export interface RepaySplit {
  date: string;
  amount: number;
  interest: number;
  principal: number;
}

/** Walk the repayment ledger chronologically. Interest accrues
    on the current principal between payments (30-day months,
    same convention as the Interest calculator); each payment
    covers accrued interest first and only the overflow reduces
    principal — so an interest settlement restarts the clock on
    the remaining principal from that payment date. */
function amortize(l: Lent): {
  principal: number;
  interest: number;
  intPaid: number;
  splits: RepaySplit[];
  intSettledTill: string | null;
} {
  const rate = l.rate ?? 0;
  let principal = l.amount;
  let interest = 0;
  let intPaid = 0;
  let intSettledTill: string | null = null;
  const splits: RepaySplit[] = [];
  let last = l.date;
  const accrueTo = (iso: string) => {
    if (rate > 0) {
      const days = Math.max(
        0,
        Math.floor(
          (new Date(iso + 'T00:00:00').getTime() -
            new Date(last + 'T00:00:00').getTime()) /
            DAY_MS
        )
      );
      interest += (principal * rate * (days / 30)) / 1200;
    }
    last = iso;
  };
  for (const r of [...l.repaid].sort((a, b) =>
    a.date.localeCompare(b.date)
  )) {
    accrueTo(r.date > last ? r.date : last);
    const toInt = Math.min(r.amount, interest);
    interest -= toInt;
    intPaid += toInt;
    principal -= r.amount - toInt;
    if (toInt > 0 && interest <= 0.005) intSettledTill = r.date;
    splits.push({
      date: r.date,
      amount: r.amount,
      interest: toInt,
      principal: r.amount - toInt,
    });
  }
  accrueTo(todayISO());
  if (principal < 0) {
    interest += principal; // overpayment beyond principal
    principal = 0;
  }
  return { principal, interest, intPaid, splits, intSettledTill };
}

/** Last date through which accrued interest was fully settled —
    after this the interest clock restarted on the remaining
    principal. Null when interest was never paid off. */
export function lentSettledTill(l: Lent): string | null {
  return amortize(l).intSettledTill;
}

/** Per-repayment interest/principal breakdown, in date order. */
export function lentRepaySplits(l: Lent): RepaySplit[] {
  return amortize(l).splits;
}

/** Repayments paired with their interest/principal split and
    original index, in date order (matches the amortize walk). */
export function lentRepayRows(l: Lent): {
  r: Lent['repaid'][number];
  idx: number;
  split: RepaySplit;
}[] {
  const splits = lentRepaySplits(l);
  return l.repaid
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => a.r.date.localeCompare(b.r.date))
    .map((e, k) => ({ ...e, split: splits[k] }));
}

/** Accrued interest still unpaid — accrues on the current
    principal since the last repayment. */
export function lentAccrued(l: Lent): number {
  return amortize(l).interest;
}

/** Interest covered by repayments so far. */
export function lentInterestPaid(l: Lent): number {
  return amortize(l).intPaid;
}

/** Principal still outstanding on a lend/borrow record. An
    interest-only payment leaves the principal untouched. */
export function lentOutstanding(l: Lent): number {
  return Math.max(0, amortize(l).principal);
}

/** Money still owed: remaining principal + unpaid accrued
    interest. */
export function lentBalance(l: Lent): number {
  const a = amortize(l);
  return a.principal + a.interest;
}

export function bankedSavings(
  expenses: Expense[],
  incomes: Income[],
  emis: Emi[],
  lents: Lent[],
  upTo: string
): number {
  const firstKey = [expenses, incomes, emis, lents].flat().reduce(
    (min, x) => (x.date.slice(0, 7) < min ? x.date.slice(0, 7) : min),
    upTo
  );
  let total = 0;
  for (let k = firstKey; k <= upTo; k = shiftMonth(k, 1)) {
    const sp = expenses
      .filter((e) => monthKey(e.date) === k)
      .reduce((a, e) => a + e.amount, 0);
    const em = emiForMonth(k, emis);
    // borrowed money adds to the month's pool; repaying it drains it
    total +=
      incomeForMonth(k, incomes) -
      sp -
      em -
      netLentMonth(k, lents) +
      netBorrMonth(k, lents);
  }
  return total;
}

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function fmtMoney(n: number, currency: string): string {
  const rounded = Math.round(n * 100) / 100;
  const str = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: Math.abs(rounded) % 1 === 0 ? 0 : 2,
  }).format(Math.abs(rounded));
  return `${n < 0 ? '-' : ''}${currency}${str}`;
}

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

export const isoDaysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

export const monthKey = (isoDate: string) => isoDate.slice(0, 7); // 'yyyy-mm'
export const currentMonthKey = () => monthKey(todayISO());

export function daysInMonth(key: string): number {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function monthShort(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString(undefined, { month: 'short' });
}

/** Next monthly debit date (ISO) for a payment that falls on `dayOfMonth`. */
export function nextDebitIso(dayOfMonth: number): string {
  const today = new Date();
  const mk = (y: number, m: number) => {
    const dim = new Date(y, m + 1, 0).getDate();
    return `${y}-${String(m + 1).padStart(2, '0')}-${String(
      Math.min(dayOfMonth, dim)
    ).padStart(2, '0')}`;
  };
  let iso = mk(today.getFullYear(), today.getMonth());
  if (iso < todayISO()) iso = mk(today.getFullYear(), today.getMonth() + 1);
  return iso;
}

export function daysUntil(iso: string): number {
  const t = new Date(todayISO() + 'T00:00:00').getTime();
  const d = new Date(iso + 'T00:00:00').getTime();
  return Math.round((d - t) / 86400000);
}

/** Compact money format, e.g. ₹50K / -₹5K — sign stays before the
    currency symbol so negatives read naturally. */
export function fmtCompact(n: number, currency: string): string {
  const sign = n < 0 ? '-' : '';
  return (
    sign +
    currency +
    new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(Math.abs(n))
  );
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const yy = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${yy}-${String(mm).padStart(2, '0')}`;
}

/** Open WhatsApp's share picker with a pre-filled message. */
export const shareWhatsApp = (text: string) =>
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');

/** Visiting-card style message for WhatsApp — the triple-backtick
    block renders monospace on phones so the box stays aligned.
    Title splits on '—': first part is the heading, second is set
    off on its own line like a name on a business card. */
export function waCard(
  title: string,
  rows: [string, string][],
  total: [string, string],
  note: string
): string {
  const W = 24; // usable inner width — fits phone screens
  const pad = (s: string, n: number) =>
    s.length > n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
  const cpad = (s: string) => {
    const t = s.slice(0, W);
    const p = W - t.length;
    return ' '.repeat(Math.floor(p / 2)) + t + ' '.repeat(p - Math.floor(p / 2));
  };
  const centered = (s: string) => `║ ${cpad(s)} ║`;
  const row = (l: string, v: string) => `║ ${pad(l, W - v.length)}${v} ║`;
  const line = '═'.repeat(W + 2);
  const [head, sub] = title.split('—').map((s) => s.trim());
  return [
    '```',
    `╔${line}╗`,
    centered(head),
    ...(sub ? [centered(`· ${sub} ·`)] : []),
    `╠${line}╣`,
    ...rows.map(([l, v]) => row(l.trim(), v)),
    `╠${line}╣`,
    centered(`${total[0].trim()} ${total[1]}`),
    `╚${line}╝`,
    '```',
    note,
    '— sent via My Budget',
  ].join('\n');
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

/** Number of monthly payments remaining, counting the current month. */
export function monthsUntil(endIso: string): number {
  const now = new Date();
  const end = new Date(endIso + 'T00:00:00');
  if (end < now) return 0;
  return (
    (end.getFullYear() - now.getFullYear()) * 12 +
    (end.getMonth() - now.getMonth()) +
    1
  );
}

/** Day of month with ordinal suffix, e.g. '5th', from an ISO date. */
export function dayOrdinal(iso: string): string {
  return ordinalNum(new Date(iso + 'T00:00:00').getDate());
}

export function ordinalNum(d: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = d % 100;
  return d + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function monthsBetween(aIso: string, bIso: string): number {
  const a = new Date(aIso);
  const b = new Date(bIso);
  return Math.max(
    1,
    (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + 1
  );
}

export const PALETTE = [
  '#0d9488',
  '#f59e0b',
  '#6366f1',
  '#ec4899',
  '#22c55e',
  '#eab308',
  '#06b6d4',
  '#f97316',
  '#8b5cf6',
  '#ef4444',
  '#64748b',
  '#84cc16',
];

/** Reads an image file into a compact JPEG data URL (max 900px,
    ~70% quality) so it fits localStorage and JSON backups. */
export function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const s = Math.min(1, 900 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * s);
      cv.height = Math.round(img.height * s);
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      resolve(cv.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not an image'));
    };
    img.src = url;
  });
}
