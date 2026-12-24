import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { useBudget } from './store';
import { buildSuggestions } from './suggestions';
import { scheduleReminders } from './notifications';
import {
  CATEGORIES,
  currentMonthKey,
  daysSinceISO,
  fmtMoney,
  todayISO,
} from './utils';
import Dashboard from './components/Dashboard';
import Emis, { type EmiSect } from './components/Emis';
import Expenses from './components/Expenses';
import Income from './components/Income';
import Goals from './components/Goals';
import MonthReview from './components/MonthReview';
import Yearly from './components/Yearly';
import Lock, { pinIsSet } from './components/Lock';
import SettingsPage from './components/SettingsPage';
import DropSelect from './components/DropSelect';

const TABS = [
  { id: 'dashboard', label: 'Home' },
  { id: 'income', label: 'Income' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'emis', label: 'Ledger' },
  { id: 'goals', label: 'Saving' },
  { id: 'settings', label: 'Profile' },
] as const;

type Tab = (typeof TABS)[number]['id'];

interface Alert {
  level: 'danger' | 'warn' | 'info';
  text: string;
  tab: Tab;
  key: string;
  targetId?: string;
  sect?: EmiSect;
}

const LEVEL_ORDER = { danger: 0, warn: 1, info: 2 } as const;

export default function App() {
  const [init] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    const shared = p.get('shared_text') ?? p.get('title');
    const quick = p.get('add') === 'expense';
    p.delete('shared_text');
    p.delete('title');
    p.delete('url');
    p.delete('add');
    const qs = p.toString();
    window.history.replaceState(
      null,
      '',
      window.location.pathname + (qs ? `?${qs}` : '')
    );
    return { shared, quick };
  });
  const [tab, setTab] = useState<Tab>(
    init.shared || init.quick ? 'expenses' : 'dashboard'
  );
  const [bellOpen, setBellOpen] = useState(false);
  // dismissed alerts persist until their next cycle (month / lend cycle)
  const [seenAlerts, setSeenAlerts] = useState<Set<string>>(() => {
    try {
      return new Set(
        JSON.parse(localStorage.getItem('mb:seen-alerts') || '[]')
      );
    } catch {
      return new Set();
    }
  });
  const markSeen = (key: string) =>
    setSeenAlerts((s) => {
      const arr = [...s, key].slice(-400); // keep the newest
      try {
        localStorage.setItem('mb:seen-alerts', JSON.stringify(arr));
      } catch {
        /* storage full — session memory still works */
      }
      return new Set(arr);
    });
  const [revOpen, setRevOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [emiSect, setEmiSect] = useState<EmiSect>('emi');
  const [qaOpen, setQaOpen] = useState(false);
  const [expFocus, setExpFocus] = useState<{
    d: string;
    n: number;
  } | null>(null);
  const [dueFocus, setDueFocus] = useState<{
    person: string;
    n: number;
  } | null>(null);
  const [locked, setLocked] = useState(pinIsSet);
  const {
    expenses,
    incomes,
    emis,
    goals,
    lents,
    reminders,
    settings,
    trash,
    undoDelete,
    updateLent,
    addExpense,
  } = useBudget();

  // theme: system | light | dark — applied to <html>, follows OS in system mode
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const t = settings.theme ?? 'system';
      const dark = t === 'dark' || (t === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', dark ? '#0b1220' : '#0d9488');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  // back stack: close overlays → home top → scroll top → exit
  const mainRef = useRef<HTMLElement>(null);
  const canGoBack =
    qaOpen || bellOpen || revOpen || yearOpen || tab !== 'dashboard';
  const goBack = () => {
    if (qaOpen) {
      setQaOpen(false);
      return;
    }
    if (bellOpen || revOpen || yearOpen) {
      setBellOpen(false);
      setRevOpen(false);
      setYearOpen(false);
      return;
    }
    if (locked) {
      CapacitorApp.exitApp();
      return;
    }
    // active page can consume the step — open preview, form, person detail
    if (
      !window.dispatchEvent(
        new CustomEvent('mb:page-back', { cancelable: true })
      )
    )
      return;
    const m = mainRef.current;
    if (tab !== 'dashboard') {
      setTab('dashboard');
      setDueFocus(null);
      requestAnimationFrame(() => m?.scrollTo({ top: 0 }));
      return;
    }
    if (m && m.scrollTop > 2) {
      m.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    CapacitorApp.exitApp();
  };
  useEffect(() => {
    const handle = CapacitorApp.addListener('backButton', goBack);
    return () => {
      handle.then((h) => h.remove());
    };
  }, [tab, bellOpen, revOpen, yearOpen, locked]);

  // floating back button — draggable anywhere, tap = back (AssistiveTouch-like)
  const [fabPos, setFabPos] = useState(() => {
    try {
      const p = JSON.parse(
        localStorage.getItem('mybudget-fab-pos') || 'null'
      );
      if (p && typeof p.x === 'number' && typeof p.y === 'number') return p;
    } catch {
      /* default position below */
    }
    return { x: window.innerWidth - 50, y: window.innerHeight / 2 };
  });
  const dragRef = useRef<{
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    moved: boolean;
  } | null>(null);
  const onFabDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      ox: fabPos.x,
      oy: fabPos.y,
      moved: false,
    };
  };
  const onFabMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 6)
      d.moved = true;
    setFabPos({
      x: Math.min(
        Math.max(d.ox + e.clientX - d.sx, 4),
        window.innerWidth - 38
      ),
      y: Math.min(
        Math.max(d.oy + e.clientY - d.sy, 4),
        window.innerHeight - 38
      ),
    });
  };
  const onFabUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.moved)
      localStorage.setItem('mybudget-fab-pos', JSON.stringify(fabPos));
    else goBack();
  };

  // one suggestion pass feeds both the bell and the dashboard list
  const allSugs = useMemo(
    () =>
      buildSuggestions(expenses, incomes, emis, goals, settings, lents),
    [expenses, incomes, emis, goals, lents, settings]
  );

  // reschedule local notifications whenever dues change
  useEffect(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 7);
    const cutoffIso = `${cutoff.getFullYear()}-${String(
      cutoff.getMonth() + 1
    ).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const wk = expenses
      .filter((e) => e.date >= cutoffIso)
      .reduce((a, e) => a + e.amount, 0);
    scheduleReminders(
      emis,
      lents,
      settings.currency,
      reminders,
      wk > 0
        ? `${fmtMoney(wk, settings.currency)} spent in the last 7 days.`
        : undefined
    );
  }, [emis, lents, reminders, expenses, settings.currency]);

  // cycle-scoped dismissal key: lends key on their reminder cycle,
  // record-linked alerts on month, free text on month + digitless signature
  // so changing amounts don't resurrect a dismissed alert
  const curMk = currentMonthKey();
  const alertKey = (a: Omit<Alert, 'key'>): string => {
    if (a.targetId?.startsWith('lent-')) {
      const l = lents.find((x) => `lent-${x.id}` === a.targetId);
      if (l) {
        const every = (l.rate ?? 0) > 0 ? 180 : 15;
        const cyc = Math.floor(daysSinceISO(l.date) / every);
        return `${a.targetId}-c${cyc}`;
      }
    }
    if (a.targetId) return `${a.targetId}:${curMk}`;
    const sig = a.text
      .replace(/[\d,]+/g, '')
      .replace(/[₹$€£%]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    return `${a.tab}:${sig}:${curMk}`;
  };

  // bell shows only actionable alerts (warn/danger); tap → source page
  const alerts: Alert[] = useMemo(
    () =>
      allSugs
        .filter(
          (s): s is typeof s & { level: Alert['level'] } =>
            s.level === 'danger' ||
            s.level === 'warn' ||
            s.level === 'good'
        )
        .map((s) => {
          const a = {
            level: s.level,
            text: s.text,
            tab: s.tab ?? ('dashboard' as Tab),
            targetId: s.targetId,
            sect: s.sect,
          };
          return { ...a, key: alertKey(a) };
        })
        .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]),
    [allSugs, lents]
  );
  const visibleAlerts = alerts.filter((a) => !seenAlerts.has(a.key));

  if (locked) return <Lock onUnlock={() => setLocked(false)} />;

  return (
    <div className="app">
      <header className="topbar">
        <h1>My Budget</h1>
        <div className="top-actions">
          <button
            className="bell"
            onClick={() => {
              setYearOpen((o) => !o);
              setBellOpen(false);
              setRevOpen(false);
            }}
            aria-label="Yearly overview"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4" />
              <path d="M8 2v4" />
              <path d="M3 10h18" />
            </svg>
          </button>
          <button
            className="bell"
            onClick={() => {
              setRevOpen((o) => !o);
              setBellOpen(false);
              setYearOpen(false);
            }}
            aria-label="Month review"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 20v-6" />
              <path d="M12 20V6" />
              <path d="M18 20v-9" />
            </svg>
          </button>
          <button
            className="bell"
            onClick={() => {
              setBellOpen((o) => !o);
              setRevOpen(false);
              setYearOpen(false);
            }}
            aria-label="Notifications"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {visibleAlerts.length > 0 && (
              <span className="bell-dot">{visibleAlerts.length}</span>
            )}
          </button>
        </div>
      </header>
      {revOpen && (
        <>
          <div className="bell-backdrop" onClick={() => setRevOpen(false)} />
          <div className="bell-panel">
            <MonthReview />
          </div>
        </>
      )}
      {yearOpen && (
        <div className="yr-overlay">
          <button
            className="btn mini yr-close"
            onClick={() => setYearOpen(false)}
          >
            ✕ Close
          </button>
          <Yearly />
        </div>
      )}
      {bellOpen && (
        <>
          <div className="bell-backdrop" onClick={() => setBellOpen(false)} />
          <div className="bell-panel">
            {visibleAlerts.length === 0 ? (
              <p className="muted small">All good — nothing needs attention.</p>
            ) : (
              visibleAlerts.map((a, i) => (
                <button
                  key={i}
                  className={`bell-item bell-${a.level}`}
                  onClick={() => {
                    setTab(a.tab);
                    if (a.sect) setEmiSect(a.sect);
                    setBellOpen(false);
                    // tapped = seen until its next cycle; lend pings
                    // also snooze the record to the next reminder cycle
                    markSeen(a.key);
                    const l = a.targetId?.startsWith('lent-')
                      ? lents.find(
                          (x) => x.id === a.targetId!.slice(5)
                        )
                      : null;
                    if (l) {
                      const period = (l.rate ?? 0) > 0 ? 180 : 15;
                      const days = Math.floor(
                        (Date.now() -
                          new Date(
                            l.date + 'T00:00:00'
                          ).getTime()) /
                          86_400_000
                      );
                      updateLent(l.id, {
                        snoozeCycle: Math.max(
                          1,
                          Math.floor(days / period)
                        ),
                      });
                      // deep-link into this person's detail like due rows
                      setDueFocus({
                        person: l.person,
                        n: Date.now(),
                      });
                    } else {
                      setDueFocus(null);
                    }
                    if (a.targetId)
                      window.setTimeout(() => {
                        const el = document.getElementById(a.targetId!);
                        el?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'center',
                        });
                        el?.classList.add('flash');
                        window.setTimeout(
                          () => el?.classList.remove('flash'),
                          1600
                        );
                      }, 60);
                  }}
                >
                  {a.text}
                </button>
              ))
            )}
          </div>
        </>
      )}
      <main ref={mainRef}>
        {tab === 'dashboard' && (
          <Dashboard
            sugs={allSugs}
            onOpenLedger={(s) => {
              setTab('emis');
              setEmiSect(s);
              setDueFocus(null);
            }}
            onOpenDue={(n) => {
              setTab(n.tab);
              if (n.sect) setEmiSect(n.sect);
              if (n.person)
                setDueFocus({ person: n.person, n: Date.now() });
              else setDueFocus(null);
              if (n.date)
                setExpFocus({ d: n.date, n: Date.now() });
              else setExpFocus(null);
              if (n.targetId)
                window.setTimeout(() => {
                  const el = document.getElementById(n.targetId!);
                  el?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                  });
                  el?.classList.add('flash');
                  window.setTimeout(
                    () => el?.classList.remove('flash'),
                    1600
                  );
                }, 60);
            }}
          />
        )}
        {tab === 'income' && <Income />}
        {tab === 'expenses' && (
          <Expenses
            sharedSms={init.shared}
            quickAdd={init.quick}
            focusDate={expFocus}
          />
        )}
        {tab === 'emis' && (
          <Emis
            sect={emiSect}
            onSect={(s) => {
              setEmiSect(s);
              // manual tab switch — drop any pending due-card focus
              setDueFocus(null);
            }}
            focusPerson={dueFocus}
          />
        )}
        {tab === 'goals' && <Goals />}
        {tab === 'settings' && <SettingsPage />}
      </main>
      {(tab === 'dashboard' || tab === 'emis') && !locked && (
        <button
          className="fab-add"
          aria-label="Quick add expense"
          title="Add expense"
          onClick={() => setQaOpen(true)}
        >
          +
        </button>
      )}
      {qaOpen && (
        <QuickAddExpense
          currency={settings.currency}
          onAdd={addExpense}
          onClose={() => setQaOpen(false)}
        />
      )}
      <nav className="tabbar">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => {
              setTab(t.id);
              // manual navigation — drop any pending due-card focus
              setDueFocus(null);
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {trash && (
        <div className="sw-banner undo-bar">
          <span>{trash.label} deleted</span>
          <button className="sw-banner-btn" onClick={undoDelete}>
            Undo
          </button>
        </div>
      )}
      <button
        className="fab-back"
        style={{
          left: Math.min(Math.max(fabPos.x, 4), window.innerWidth - 38),
          top: Math.min(Math.max(fabPos.y, 4), window.innerHeight - 38),
        }}
        onPointerDown={onFabDown}
        onPointerMove={onFabMove}
        onPointerUp={onFabUp}
        onPointerCancel={() => (dragRef.current = null)}
        aria-label={canGoBack ? 'Back' : 'Exit app'}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <circle
            cx="12"
            cy="12"
            r="9.2"
            stroke="currentColor"
            strokeWidth="1.4"
            opacity="0.9"
          />
          <circle
            cx="12"
            cy="12"
            r="6.2"
            stroke="currentColor"
            strokeWidth="1.2"
            opacity="0.9"
          />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      </button>
    </div>
  );
}

function QuickAddExpense({
  currency,
  onAdd,
  onClose,
}: {
  currency: string;
  onAdd: (e: {
    date: string;
    amount: number;
    category: string;
    note: string;
  }) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [note, setNote] = useState('');

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const amt = parseFloat(amount);
    if (!(amt > 0)) return;
    onAdd({ date, amount: amt, category, note: note.trim() });
    onClose();
  };

  return (
    <div className="qa-overlay" onClick={onClose}>
      <div
        className="card qa-card"
        role="dialog"
        aria-label="Quick add expense"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="chart-head">
          <h3>Add expense</h3>
          <button
            className="btn icon"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <form className="form" onSubmit={submit}>
          <div className="form-row">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              autoFocus
              placeholder={`Amount (${currency})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="form-row">
            <DropSelect
              value={category}
              onChange={setCategory}
              options={[...CATEGORIES]}
              ariaLabel="Expense category"
            />
            <input
              placeholder="Note (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="btn-row">
            <button className="btn mini" type="submit">
              Add expense
            </button>
            <button
              type="button"
              className="btn mini"
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
