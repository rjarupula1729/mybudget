import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { idbGet, idbSet } from './db';
import type {
  BudgetData,
  Emi,
  Expense,
  Income,
  Lent,
  RecurringItem,
  Reminder,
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

const mergeFallback = <T,>(fallback: T, parsed: T): T =>
  Array.isArray(fallback)
    ? parsed
    : ({ ...(fallback as object), ...(parsed as object) } as T);

function usePersistent<T>(
  key: string,
  fallback: T,
  onSaveError: () => void
) {
  const [value, setValue] = useState<T>(fallback);
  const [hydrated, setHydrated] = useState(false);
  const hydratedRef = useRef(false);

  // hydrate from IndexedDB, migrating any legacy localStorage copy
  useEffect(() => {
    let alive = true;
    (async () => {
      let parsed: T | undefined;
      let hadLegacy = false;
      try {
        parsed = await idbGet<T>(key);
      } catch {
        parsed = undefined;
      }
      if (parsed === undefined) {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            parsed = JSON.parse(raw) as T;
            hadLegacy = true;
          } catch {
            parsed = undefined;
          }
        }
      }
      if (!alive) return;
      hydratedRef.current = true;
      if (parsed !== undefined)
        setValue(mergeFallback(fallback, parsed));
      setHydrated(true);
      if (hadLegacy)
        // once the migrated copy lands in IndexedDB, free the old slot
        idbSet(key, parsed)
          .then(() => localStorage.removeItem(key))
          .catch(() => {});
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet(key, value).catch(onSaveError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, value]);

  return [value, setValue, hydrated] as const;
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
  updateRecurring: (
    id: string,
    patch: Partial<Omit<RecurringItem, 'id'>>
  ) => void;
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
  reminders: Reminder[];
  addReminder: (r: Omit<Reminder, 'id'>) => void;
  deleteReminder: (id: string) => void;
  trash: { label: string; restore: () => void } | null;
  undoDelete: () => void;
  setSettings: (s: Settings) => void;
  exportData: () => string;
  importData: (json: string) => boolean;
  resetAll: () => void;
}

const BudgetContext = createContext<BudgetState | null>(null);

export interface BackupSummary {
  expenses: number;
  incomes: number;
  emis: number;
  goals: number;
  recurring: number;
  lents: number;
  settings: boolean;
}

/* Parses + validates a backup file and returns record counts, or null if
   the file isn't a recognizable MyBudget backup. */
export function summarizeBackup(json: string): BackupSummary | null {
  try {
    const d = JSON.parse(json) as Partial<BudgetData>;
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const has =
      Array.isArray(d.expenses) ||
      Array.isArray(d.incomes) ||
      Array.isArray(d.emis) ||
      Array.isArray(d.goals) ||
      Array.isArray(d.recurring) ||
      Array.isArray(d.lents) ||
      (!!d.settings && typeof d.settings === 'object');
    if (!has) return null;
    const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
    return {
      expenses: len(d.expenses),
      incomes: len(d.incomes),
      emis: len(d.emis),
      goals: len(d.goals),
      recurring: len(d.recurring),
      lents: len(d.lents),
      settings: !!d.settings && typeof d.settings === 'object',
    };
  } catch {
    return null;
  }
}

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [saveFailed, setSaveFailed] = useState(false);
  const onSaveError = () => setSaveFailed(true);
  const [expenses, setExpenses, exReady] = usePersistent<Expense[]>(
    'mb:expenses',
    [],
    onSaveError
  );
  const [incomes, setIncomes, inReady] = usePersistent<Income[]>(
    'mb:incomes',
    [],
    onSaveError
  );
  const [emis, setEmis, emReady] = usePersistent<Emi[]>(
    'mb:emis',
    [],
    onSaveError
  );
  const [goals, setGoals, gReady] = usePersistent<SavingsGoal[]>(
    'mb:goals',
    [],
    onSaveError
  );
  const [recurring, setRecurring, rReady] = usePersistent<RecurringItem[]>(
    'mb:recurring',
    [],
    onSaveError
  );
  const [lents, setLents, lReady] = usePersistent<Lent[]>(
    'mb:lents',
    [],
    onSaveError
  );
  const [reminders, setReminders, remReady] = usePersistent<Reminder[]>(
    'mb:reminders',
    [],
    onSaveError
  );
  const [settings, setSettingsState, sReady] = usePersistent<Settings>(
    'mb:settings',
    DEFAULT_SETTINGS,
    onSaveError
  );
  const ready =
    exReady &&
    inReady &&
    emReady &&
    gReady &&
    rReady &&
    lReady &&
    remReady &&
    sReady;

  // undo-on-delete: the last deleted record sits here ~6s; restoring
  // re-inserts it at its original index
  const [trash, setTrash] = useState<BudgetState['trash']>(null);
  const trashTimer = useRef<number | undefined>(undefined);
  const stageTrash = (label: string, restore: () => void) => {
    window.clearTimeout(trashTimer.current);
    setTrash({ label, restore });
    trashTimer.current = window.setTimeout(() => setTrash(null), 6000);
  };
  const undoDelete = () => {
    window.clearTimeout(trashTimer.current);
    trash?.restore();
    setTrash(null);
  };
  const reinsert = <T,>(xs: T[], item: T, index: number): T[] => {
    const copy = [...xs];
    copy.splice(Math.min(index, copy.length), 0, item);
    return copy;
  };

  // migrate legacy records: old EMIs used startDate/endDate, no `date`
  useEffect(() => {
    if (!ready) return;
    setEmis((xs) =>
      xs.map((e) => {
        const legacy = e as Emi & { startDate?: string };
        return legacy.date
          ? e
          : { ...e, date: legacy.startDate ?? legacy.endDate ?? '' };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // auto-create entries for recurring items in months not yet generated
  useEffect(() => {
    if (!ready) return;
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
  }, [ready]);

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
    deleteExpense: (id) => {
      const i = expenses.findIndex((e) => e.id === id);
      setExpenses((xs) => xs.filter((e) => e.id !== id));
      if (i >= 0)
        stageTrash('Expense', () =>
          setExpenses((xs) => reinsert(xs, expenses[i], i))
        );
    },
    addIncome: (i) => setIncomes((xs) => [...xs, { ...i, id: uid() }]),
    updateIncome: (id, patch) =>
      setIncomes((xs) => xs.map((i) => (i.id === id ? { ...i, ...patch } : i))),
    deleteIncome: (id) => {
      const i = incomes.findIndex((x) => x.id === id);
      setIncomes((xs) => xs.filter((x) => x.id !== id));
      if (i >= 0)
        stageTrash('Income', () =>
          setIncomes((xs) => reinsert(xs, incomes[i], i))
        );
    },
    addEmi: (e) => setEmis((xs) => [...xs, { ...e, id: uid() }]),
    updateEmi: (id, patch) =>
      setEmis((xs) => xs.map((e) => (e.id === id ? { ...e, ...patch } : e))),
    deleteEmi: (id) => {
      const i = emis.findIndex((e) => e.id === id);
      setEmis((xs) => xs.filter((e) => e.id !== id));
      if (i >= 0)
        stageTrash('EMI', () => setEmis((xs) => reinsert(xs, emis[i], i)));
    },
    addGoal: (g) => setGoals((xs) => [...xs, { ...g, id: uid() }]),
    updateGoal: (id, patch) =>
      setGoals((xs) => xs.map((g) => (g.id === id ? { ...g, ...patch } : g))),
    deleteGoal: (id) => {
      const i = goals.findIndex((g) => g.id === id);
      setGoals((xs) => xs.filter((g) => g.id !== id));
      if (i >= 0)
        stageTrash('Goal', () =>
          setGoals((xs) => reinsert(xs, goals[i], i))
        );
    },
    recurring,
    addRecurring: (r) => setRecurring((xs) => [...xs, { ...r, id: uid() }]),
    updateRecurring: (id, patch) =>
      setRecurring((xs) =>
        xs.map((r) => (r.id === id ? { ...r, ...patch } : r))
      ),
    deleteRecurring: (id) => {
      const i = recurring.findIndex((r) => r.id === id);
      setRecurring((xs) => xs.filter((r) => r.id !== id));
      if (i >= 0)
        stageTrash('Repeating entry', () =>
          setRecurring((xs) => reinsert(xs, recurring[i], i))
        );
    },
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
    deleteLent: (id) => {
      const i = lents.findIndex((l) => l.id === id);
      setLents((xs) => xs.filter((l) => l.id !== id));
      if (i >= 0)
        stageTrash('Ledger record', () =>
          setLents((xs) => reinsert(xs, lents[i], i))
        );
    },
    reminders,
    addReminder: (r) =>
      setReminders((xs) => [...xs, { ...r, id: uid() }]),
    deleteReminder: (id) =>
      setReminders((xs) => xs.filter((r) => r.id !== id)),
    trash,
    undoDelete,
    setSettings: setSettingsState,
    exportData: () =>
      JSON.stringify(
        {
          expenses,
          incomes,
          emis,
          goals,
          recurring,
          lents,
          reminders,
          settings,
        },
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
        if (Array.isArray(d.reminders)) setReminders(d.reminders);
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

  if (!ready)
    return (
      <div className="sw-banner" style={{ top: '40%' }}>
        <span>Loading your data…</span>
      </div>
    );

  return (
    <BudgetContext.Provider value={state}>
      {saveFailed && (
        <div className="sw-banner">
          <span>Couldn't save — device storage may be full. Export a backup.</span>
        </div>
      )}
      {children}
    </BudgetContext.Provider>
  );
}

export function useBudget(): BudgetState {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used within BudgetProvider');
  return ctx;
}
