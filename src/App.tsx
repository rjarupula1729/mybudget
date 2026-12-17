import { useState } from 'react';
import { useBudget } from './store';
import { currentMonthKey, fmtMoney, monthKey } from './utils';
import Dashboard from './components/Dashboard';
import Emis from './components/Emis';
import Expenses from './components/Expenses';
import Income from './components/Income';
import Goals from './components/Goals';
import SettingsPage from './components/SettingsPage';

const TABS = [
  { id: 'dashboard', label: 'Home' },
  { id: 'income', label: 'Income' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'emis', label: 'EMIs' },
  { id: 'goals', label: 'Saving' },
  { id: 'settings', label: 'Profile' },
] as const;

type Tab = (typeof TABS)[number]['id'];

interface Alert {
  level: 'danger' | 'warn' | 'info';
  text: string;
  tab: Tab;
}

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
  const { expenses, lents, settings } = useBudget();

  const alerts: Alert[] = [];
  const cur = currentMonthKey();
  for (const [cat, budget] of Object.entries(settings.budgets)) {
    if (!budget || budget <= 0) continue;
    const spent = expenses
      .filter((e) => monthKey(e.date) === cur && e.category === cat)
      .reduce((a, e) => a + e.amount, 0);
    if (spent > budget)
      alerts.push({
        level: 'danger',
        text: `${cat}: over limit by ${fmtMoney(spent - budget, settings.currency)}`,
        tab: 'expenses',
      });
    else if (spent >= budget * 0.8)
      alerts.push({
        level: 'warn',
        text: `${cat}: ${Math.round((spent / budget) * 100)}% of limit used`,
        tab: 'expenses',
      });
  }
  for (const l of lents) {
    const pending = l.amount - l.repaid.reduce((a, r) => a + r.amount, 0);
    if (pending <= 0) continue;
    const days = Math.floor(
      (Date.now() - new Date(l.date + 'T00:00:00').getTime()) / 86_400_000
    );
    if (days >= 15)
      alerts.push({
        level: 'warn',
        text: `${fmtMoney(pending, settings.currency)} owed by ${l.person} — follow-up #${Math.floor(days / 15)} due`,
        tab: 'settings',
      });
  }
  alerts.sort(
    (a, b) =>
      ({ danger: 0, warn: 1, info: 2 })[a.level] -
      ({ danger: 0, warn: 1, info: 2 })[b.level]
  );

  return (
    <div className="app">
      <header className="topbar">
        <h1>My Budget</h1>
        <button
          className="bell"
          onClick={() => setBellOpen((o) => !o)}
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
      </header>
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
                    setBellOpen(false);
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
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'income' && <Income />}
        {tab === 'expenses' && (
          <Expenses sharedSms={init.shared} quickAdd={init.quick} />
        )}
        {tab === 'emis' && <Emis />}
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
    </div>
  );
}
