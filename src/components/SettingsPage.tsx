import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useBudget } from '../store';
import { CATEGORIES, fmtMoney } from '../utils';
import Lends from './Lends';

const PRESET_CURRENCIES = ['₹', '$', '€', '£', '¥', 'د.إ', 'RM', 'R'];

export default function SettingsPage() {
  const {
    expenses,
    incomes,
    emis,
    goals,
    recurring,
    lents,
    settings,
    setSettings,
    exportData,
    importData,
    resetAll,
  } = useBudget();
  const [income, setIncome] = useState(String(settings.monthlyIncome || ''));
  const [target, setTarget] = useState(String(settings.savingsTargetPct));
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const saveCore = () => {
    setSettings({
      ...settings,
      monthlyIncome: parseFloat(income) || 0,
      savingsTargetPct: parseFloat(target) || 0,
    });
    setMsg('Saved.');
    setTimeout(() => setMsg(''), 2000);
  };

  const [bCat, setBCat] = useState(CATEGORIES[0]);
  const [bAmt, setBAmt] = useState('');
  const [installEvt, setInstallEvt] = useState<{
    prompt: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as unknown as { prompt: () => Promise<void> });
    };
    const onInstalled = () => setInstallEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const setBudget = (cat: string, raw: string) => {
    const v = parseFloat(raw);
    const budgets = { ...settings.budgets };
    if (!v || v <= 0) delete budgets[cat];
    else budgets[cat] = v;
    setSettings({ ...settings, budgets });
  };

  const addBudget = (ev: FormEvent) => {
    ev.preventDefault();
    if (!parseFloat(bAmt) || parseFloat(bAmt) <= 0) return;
    setBudget(bCat, bAmt);
    setBAmt('');
  };

  const budgetList = CATEGORIES.filter((cat) => settings.budgets[cat]);

  const download = () => {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mybudget-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onImport = (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    f.text().then((text) => {
      setMsg(importData(text) ? 'Backup imported.' : 'Invalid backup file.');
    });
    ev.target.value = '';
  };

  return (
    <>
      <h2 className="page-title">User Profile</h2>

      {installEvt && (
        <div className="card">
          <button
            className="btn"
            onClick={() => {
              installEvt.prompt();
              setInstallEvt(null);
            }}
          >
            Install app
          </button>
          <p className="muted small">
            Add My Budget to your home screen — works offline and gets an
            “Add expense” quick action.
          </p>
        </div>
      )}

      <details className="card collapse" open>
        <summary>
          <h3>Currency</h3>
        </summary>
        <div className="cur-row">
          <input
            className="cur-input"
            value={settings.currency}
            maxLength={4}
            onChange={(e) =>
              setSettings({ ...settings, currency: e.target.value || '₹' })
            }
          />
          <div className="cur-presets">
            {PRESET_CURRENCIES.map((p) => (
              <button
                key={p}
                className={settings.currency === p ? 'pill active' : 'pill'}
                onClick={() => setSettings({ ...settings, currency: p })}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </details>

      <details className="card collapse">
        <summary>
          <h3>Income &amp; savings target</h3>
        </summary>
        <div className="form">
          <div className="form-row">
            <label className="field">
              <span className="field-label">
                Default monthly income (used if none logged)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={income}
                onChange={(e) => setIncome(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Savings target (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          </div>
          <button className="btn" onClick={saveCore}>
            Save
          </button>
          {msg && <p className="muted small">{msg}</p>}
        </div>
      </details>

      <details className="card collapse" open>
        <summary>
          <h3>Category budgets</h3>
        </summary>
        <p className="muted small">
          Monthly limits per category — the dashboard and Expenses page warn
          you as you approach or cross them.
        </p>
        <form className="form" onSubmit={addBudget}>
          <div className="form-row">
            <select value={bCat} onChange={(e) => setBCat(e.target.value)}>
              {CATEGORIES.map((cat) => (
                <option key={cat}>{cat}</option>
              ))}
            </select>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              placeholder={`Monthly limit (${settings.currency})`}
              value={bAmt}
              onChange={(e) => setBAmt(e.target.value)}
              required
            />
          </div>
          <button className="btn" type="submit">
            Set budget
          </button>
        </form>
        {budgetList.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {budgetList.map((cat) => (
              <div className="row" key={cat}>
                <div className="row-main">
                  <span className="row-note">{cat}</span>
                </div>
                <span className="amt">
                  {fmtMoney(settings.budgets[cat], settings.currency)}/mo
                </span>
                <button
                  className="btn icon"
                  onClick={() => {
                    setBCat(cat);
                    setBAmt(String(settings.budgets[cat]));
                  }}
                  aria-label={`Edit ${cat} budget`}
                >
                  ✎
                </button>
                <button
                  className="btn icon"
                  onClick={() => setBudget(cat, '')}
                  aria-label={`Remove ${cat} budget`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </details>

      <details className="card collapse" open>
        <summary>
          <h3>Data</h3>
        </summary>
        <p className="muted small">
          Data is stored only on this device (browser storage). Export a backup
          to move it elsewhere.
        </p>
        <div className="btn-row">
          <button
            className="btn"
            onClick={() =>
              import('../report').then((r) =>
                r.downloadLedgerPdf(
                  {
                    expenses,
                    incomes,
                    emis,
                    goals,
                    recurring,
                    lents,
                    settings,
                  },
                  'month'
                )
              )
            }
          >
            Monthly ledger
          </button>
          <button
            className="btn secondary"
            onClick={() =>
              import('../report').then((r) =>
                r.downloadLedgerPdf(
                  {
                    expenses,
                    incomes,
                    emis,
                    goals,
                    recurring,
                    lents,
                    settings,
                  },
                  'year'
                )
              )
            }
          >
            Yearly ledger
          </button>
          <button className="btn secondary" onClick={download}>
            Export backup
          </button>
          <button
            className="btn secondary"
            onClick={() => fileRef.current?.click()}
          >
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={onImport}
          />
          <button
            className="btn danger"
            onClick={() => {
              if (window.confirm('Delete ALL data on this device?'))
                resetAll();
            }}
          >
            Clear all data
          </button>
        </div>
      </details>

      <Lends />
    </>
  );
}
