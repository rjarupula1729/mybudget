import { useState } from 'react';
import Dashboard from './components/Dashboard';
import Emis from './components/Emis';
import Expenses from './components/Expenses';
import Income from './components/Income';
import Goals from './components/Goals';
import Lends from './components/Lends';
import SettingsPage from './components/SettingsPage';

const TABS = [
  { id: 'dashboard', label: 'Home' },
  { id: 'income', label: 'Income' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'emis', label: 'EMIs' },
  { id: 'lends', label: 'Lend' },
  { id: 'goals', label: 'Saving' },
  { id: 'settings', label: 'Profile' },
] as const;

type Tab = (typeof TABS)[number]['id'];

export default function App() {
  const [tab, setTab] = useState<Tab>(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get('shared_text') ? 'expenses' : 'dashboard';
  });
  const sharedSms = useState<string | null>(() => {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('shared_text') ?? p.get('title');
    if (t) {
      p.delete('shared_text');
      p.delete('title');
      p.delete('url');
      const qs = p.toString();
      window.history.replaceState(
        null,
        '',
        window.location.pathname + (qs ? `?${qs}` : '')
      );
    }
    return t;
  })[0];

  return (
    <div className="app">
      <header className="topbar">
        <h1>My Budget</h1>
      </header>
      <main>
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'income' && <Income />}
        {tab === 'expenses' && <Expenses sharedSms={sharedSms} />}
        {tab === 'emis' && <Emis />}
        {tab === 'lends' && <Lends />}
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
