import type { Income } from './types';

export const CATEGORIES = [
  'Rent / Housing',
  'Groceries',
  'Dining Out',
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

/** Income recorded for a month; falls back to the configured default. */
export function incomeForMonth(
  key: string,
  incomes: Income[],
  fallback: number
): number {
  const total = incomes
    .filter((i) => monthKey(i.date) === key)
    .reduce((a, i) => a + i.amount, 0);
  return total > 0 ? total : fallback;
}

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function fmtMoney(n: number, currency: string): string {
  const rounded = Math.round(n * 100) / 100;
  const str = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: rounded % 1 === 0 ? 0 : 2,
  }).format(rounded);
  return `${currency}${str}`;
}

export const todayISO = () => {
  const d = new Date();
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

/** Compact money format, e.g. ₹50K — for tight chart labels. */
export function fmtCompact(n: number, currency: string): string {
  return (
    currency +
    new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(n)
  );
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const yy = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${yy}-${String(mm).padStart(2, '0')}`;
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
