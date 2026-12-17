import { useState } from 'react';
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

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');

  return (
    <div className="app">
      <header className="topbar">
        <h1>My Budget</h1>
      </header>
      <main>
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'income' && <Income />}
        {tab === 'expenses' && <Expenses />}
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
