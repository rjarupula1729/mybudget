import { useEffect, useMemo, useState } from 'react';
import { useBudget } from './store';
import { buildSuggestions } from './suggestions';
import Dashboard from './components/Dashboard';
import Emis, { type EmiSect } from './components/Emis';
import Expenses from './components/Expenses';
import Income from './components/Income';
import Goals from './components/Goals';
import MonthReview from './components/MonthReview';
import Yearly from './components/Yearly';
import Lock, { pinIsSet } from './components/Lock';
import SettingsPage from './components/SettingsPage';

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
  const [revOpen, setRevOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [emiSect, setEmiSect] = useState<EmiSect>('emi');
  const [locked, setLocked] = useState(pinIsSet);
  const {
    expenses,
    incomes,
    emis,
    goals,
    lents,
    settings,
    trash,
    undoDelete,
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

  // one suggestion pass feeds both the bell and the dashboard list
  const allSugs = useMemo(
    () =>
      buildSuggestions(expenses, incomes, emis, goals, settings, lents),
    [expenses, incomes, emis, goals, lents, settings]
  );

  // bell shows only actionable alerts (warn/danger); tap → source page
  const alerts: Alert[] = useMemo(
    () =>
      allSugs
        .filter(
          (s): s is typeof s & { level: Alert['level'] } =>
            s.level === 'danger' || s.level === 'warn'
        )
        .map((s) => ({
          level: s.level,
          text: s.text,
          tab: s.tab ?? 'dashboard',
          targetId: s.targetId,
          sect: s.sect,
        }))
        .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]),
    [allSugs]
  );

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
            {alerts.length > 0 && (
              <span className="bell-dot">{alerts.length}</span>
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
            {alerts.length === 0 ? (
              <p className="muted small">All good — nothing needs attention.</p>
            ) : (
              alerts.map((a, i) => (
                <button
                  key={i}
                  className={`bell-item bell-${a.level}`}
                  onClick={() => {
                    setTab(a.tab);
                    if (a.sect) setEmiSect(a.sect);
                    setBellOpen(false);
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
      <main>
        {tab === 'dashboard' && (
          <Dashboard
            sugs={allSugs}
            onOpenLedger={(s) => {
              setTab('emis');
              setEmiSect(s);
            }}
          />
        )}
        {tab === 'income' && <Income />}
        {tab === 'expenses' && (
          <Expenses sharedSms={init.shared} quickAdd={init.quick} />
        )}
        {tab === 'emis' && (
          <Emis sect={emiSect} onSect={setEmiSect} />
        )}
        {tab === 'goals' && <Goals />}
        {tab === 'settings' && <SettingsPage />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => setTab(t.id)}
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
    </div>
  );
}
