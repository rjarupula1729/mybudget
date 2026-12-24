export interface Income {
  id: string;
  date: string; // ISO yyyy-mm-dd
  amount: number;
  source: string; // e.g. Salary, Freelance
  note?: string; // details — which client, which investment, etc.
}

export interface Expense {
  id: string;
  date: string; // ISO yyyy-mm-dd
  amount: number;
  category: string;
  note: string;
  mood?: 'regret' | 'worth'; // self-tag — regret shows up in the month report
  proof?: string; // data URL — receipt/bill photo, downscaled
}

export interface Emi {
  id: string;
  name: string;
  amount: number; // monthly installment
  date: string; // ISO yyyy-mm-dd — EMI debit date / first EMI
  endDate?: string; // ISO yyyy-mm-dd — last payment, if known
  paidMonths?: string[]; // 'yyyy-mm' keys the user marked as paid
  paidDetails?: Record<
    string,
    {
      mode?: 'cash' | 'online';
      proof?: string; // data URL — online payment screenshot/memo
      note?: string; // cash confirmation text
    }
  >; // per-month payment info, keyed 'yyyy-mm'
  proof?: string; // data URL — proof-of-payment image, downscaled
}

export interface RecurringItem {
  id: string;
  kind: 'income' | 'expense';
  label: string; // source or category
  amount: number;
  note: string;
  dayOfMonth: number; // 1-31
  lastGenerated?: string; // 'yyyy-mm' of last auto-created entry
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  deadline?: string; // ISO yyyy-mm-dd
  account?: string; // where it's parked, e.g. ICICI, SBI
  history?: { date: string; amount: number; note?: string }[]; // contribution ledger
  lockedUntil?: string; // ISO yyyy-mm-dd — committed not to spend till this date
  lockBrokenAt?: string; // ISO yyyy-mm-dd — set if the lock was broken early
  lockBreaks?: {
    date: string; // ISO yyyy-mm-dd
    amount: number; // how much was pulled out of the goal (0 = just unlocked)
    reason: string; // why — emergency, planned spend, etc.
  }[];
}

export interface Lent {
  id: string;
  person: string;
  amount: number; // total lent
  date: string; // ISO yyyy-mm-dd — when lent
  note: string;
  repaid: {
    date: string;
    amount: number;
    mode?: 'cash' | 'online';
    proof?: string; // data URL — online payment screenshot/memo
    note?: string; // cash confirmation text, e.g. 'hand-to-hand'
  }[]; // partial repayments
  borrowed?: boolean; // true = money you took from person (you owe them)
  mode?: 'cash' | 'online'; // how the principal moved — given (lent) / received (borrowed)
  rate?: number; // annual interest % — set = lend-by-interest (6mo follow-ups), unset = friendly loan (15d)
  proof?: string; // data URL — proof image, downscaled
  snoozeCycle?: number; // "remind later" — follow-up index deferred to the next ping point
}

export interface Settings {
  name?: string; // display name for the greeting — empty = 'Guest'
  currency: string; // symbol shown before amounts, e.g. ₹ $
  savingsTargetPct: number; // e.g. 20
  budgets: Record<string, number>; // per-category monthly limits
  theme?: 'system' | 'light' | 'dark';
}

export interface Reminder {
  id: string;
  date: string; // ISO yyyy-mm-dd — when it should ping
  note: string; // what to remember, e.g. 'collect ₹5k from Raj'
}

export interface BudgetData {
  expenses: Expense[];
  incomes: Income[];
  emis: Emi[];
  goals: SavingsGoal[];
  recurring: RecurringItem[];
  lents: Lent[];
  reminders?: Reminder[];
  settings: Settings;
}
