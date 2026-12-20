import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type {
  BudgetData,
  Emi,
  Expense,
  Income,
  Lent,
  RecurringItem,
  SavingsGoal,
  Settings,
} from './types';
import {
  currentMonthKey,
  daysInMonth,
  shiftMonth,
  uid,
} from './utils';

export const DEFAULT_SETTINGS: Settings = {
  currency: '₹',
  savingsTargetPct: 20,
  budgets: {},
};

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) return parsed as T;
    return { ...(fallback as object), ...parsed } as T;
  } catch {
    return fallback;
  }
}

function usePersistent<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => load(key, fallback));
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // storage full / private mode — data simply won't persist
    }
  }, [key, value]);
  return [value, setValue] as const;
}

interface BudgetState {
  expenses: Expense[];
  incomes: Income[];
  emis: Emi[];
  goals: SavingsGoal[];
  settings: Settings;
  addExpense: (e: Omit<Expense, 'id'>) => void;
  updateExpense: (id: string, patch: Partial<Omit<Expense, 'id'>>) => void;
  deleteExpense: (id: string) => void;
  addIncome: (i: Omit<Income, 'id'>) => void;
  updateIncome: (id: string, patch: Partial<Omit<Income, 'id'>>) => void;
  deleteIncome: (id: string) => void;
  addEmi: (e: Omit<Emi, 'id'>) => void;
  updateEmi: (id: string, patch: Partial<Omit<Emi, 'id'>>) => void;
  deleteEmi: (id: string) => void;
  addGoal: (g: Omit<SavingsGoal, 'id'>) => void;
  updateGoal: (id: string, patch: Partial<SavingsGoal>) => void;
  deleteGoal: (id: string) => void;
  recurring: RecurringItem[];
  addRecurring: (r: Omit<RecurringItem, 'id'>) => void;
  deleteRecurring: (id: string) => void;
  lents: Lent[];
  addLent: (l: Omit<Lent, 'id' | 'repaid'>) => void;
  updateLent: (id: string, patch: Partial<Lent>) => void;
  addRepayment: (
    id: string,
    date: string,
    amount: number,
    mode?: 'cash' | 'online',
    proof?: string,
    note?: string
  ) => void;
  deleteLent: (id: string) => void;
  setSettings: (s: Settings) => void;
  exportData: () => string;
  importData: (json: string) => boolean;
  resetAll: () => void;
}

const BudgetContext = createContext<BudgetState | null>(null);

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [expenses, setExpenses] = usePersistent<Expense[]>('mb:expenses', []);
  const [incomes, setIncomes] = usePersistent<Income[]>('mb:incomes', []);
  const [emis, setEmis] = usePersistent<Emi[]>('mb:emis', []);
  const [goals, setGoals] = usePersistent<SavingsGoal[]>('mb:goals', []);
  const [recurring, setRecurring] = usePersistent<RecurringItem[]>(
    'mb:recurring',
    []
  );
  const [lents, setLents] = usePersistent<Lent[]>('mb:lents', []);
  const [settings, setSettingsState] = usePersistent<Settings>(
    'mb:settings',
    DEFAULT_SETTINGS
  );

  // migrate legacy records: old EMIs used startDate/endDate, no `date`
  useEffect(() => {
    setEmis((xs) =>
      xs.map((e) => {
        const legacy = e as Emi & { startDate?: string };
        return legacy.date
          ? e
          : { ...e, date: legacy.startDate ?? legacy.endDate ?? '' };
      })
    );
  }, [setEmis]);

  // auto-create entries for recurring items in months not yet generated
  useEffect(() => {
    const cur = currentMonthKey();
    const addE: Expense[] = [];
    const addI: Income[] = [];
    let changed = false;
    const next = recurring.map((r) => {
      if (!r.lastGenerated || r.lastGenerated >= cur) return r;
      const copy = { ...r };
      for (
        let k = shiftMonth(r.lastGenerated, 1);
        k <= cur;
        k = shiftMonth(k, 1)
      ) {
        const day = String(
          Math.min(r.dayOfMonth, daysInMonth(k))
        ).padStart(2, '0');
        const base = {
          id: uid(),
          date: `${k}-${day}`,
          amount: r.amount,
          note: r.note,
        };
        if (r.kind === 'expense') addE.push({ ...base, category: r.label });
        else addI.push({ ...base, source: r.label });
        copy.lastGenerated = k;
      }
      changed = true;
      return copy;
    });
    if (!changed) return;
    if (addE.length) setExpenses((xs) => [...xs, ...addE]);
    if (addI.length) setIncomes((xs) => [...xs, ...addI]);
    setRecurring(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const state: BudgetState = {
    expenses,
    incomes,
    emis,
    goals,
    settings,
    addExpense: (e) =>
      setExpenses((xs) => [...xs, { ...e, id: uid() }]),
    updateExpense: (id, patch) =>
      setExpenses((xs) => xs.map((e) => (e.id === id ? { ...e, ...patch } : e))),
    deleteExpense: (id) => setExpenses((xs) => xs.filter((e) => e.id !== id)),
    addIncome: (i) => setIncomes((xs) => [...xs, { ...i, id: uid() }]),
    updateIncome: (id, patch) =>
      setIncomes((xs) => xs.map((i) => (i.id === id ? { ...i, ...patch } : i))),
    deleteIncome: (id) => setIncomes((xs) => xs.filter((i) => i.id !== id)),
    addEmi: (e) => setEmis((xs) => [...xs, { ...e, id: uid() }]),
    updateEmi: (id, patch) =>
      setEmis((xs) => xs.map((e) => (e.id === id ? { ...e, ...patch } : e))),
    deleteEmi: (id) => setEmis((xs) => xs.filter((e) => e.id !== id)),
    addGoal: (g) => setGoals((xs) => [...xs, { ...g, id: uid() }]),
    updateGoal: (id, patch) =>
      setGoals((xs) => xs.map((g) => (g.id === id ? { ...g, ...patch } : g))),
    deleteGoal: (id) => setGoals((xs) => xs.filter((g) => g.id !== id)),
    recurring,
    addRecurring: (r) => setRecurring((xs) => [...xs, { ...r, id: uid() }]),
    deleteRecurring: (id) =>
      setRecurring((xs) => xs.filter((r) => r.id !== id)),
    lents,
    addLent: (l) =>
      setLents((xs) => [...xs, { ...l, repaid: [], id: uid() }]),
    updateLent: (id, patch) =>
      setLents((xs) => xs.map((l) => (l.id === id ? { ...l, ...patch } : l))),
    addRepayment: (id, date, amount, mode, proof, note) =>
      setLents((xs) =>
        xs.map((l) =>
          l.id === id
            ? {
                ...l,
                repaid: [...l.repaid, { date, amount, mode, proof, note }],
              }
            : l
        )
      ),
    deleteLent: (id) => setLents((xs) => xs.filter((l) => l.id !== id)),
    setSettings: setSettingsState,
    exportData: () =>
      JSON.stringify(
        { expenses, incomes, emis, goals, recurring, lents, settings },
        null,
        2
      ),
    importData: (json) => {
      try {
        const d = JSON.parse(json) as Partial<BudgetData>;
        if (
          !Array.isArray(d.expenses) &&
          !Array.isArray(d.incomes) &&
          !Array.isArray(d.emis) &&
          !Array.isArray(d.goals)
        )
          return false;
        if (Array.isArray(d.expenses)) setExpenses(d.expenses);
        if (Array.isArray(d.incomes)) setIncomes(d.incomes);
        if (Array.isArray(d.emis)) setEmis(d.emis);
        if (Array.isArray(d.goals)) setGoals(d.goals);
        if (Array.isArray(d.recurring)) setRecurring(d.recurring);
        if (Array.isArray(d.lents)) setLents(d.lents);
        if (d.settings)
          setSettingsState({ ...DEFAULT_SETTINGS, ...d.settings });
        return true;
      } catch {
        return false;
      }
    },
    resetAll: () => {
      setExpenses([]);
      setIncomes([]);
      setEmis([]);
      setGoals([]);
      setRecurring([]);
      setLents([]);
      setSettingsState(DEFAULT_SETTINGS);
    },
  };

  return (
    <BudgetContext.Provider value={state}>{children}</BudgetContext.Provider>
  );
}

export function useBudget(): BudgetState {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used within BudgetProvider');
  return ctx;
}
