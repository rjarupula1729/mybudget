import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { summarizeBackup, useBudget, type BackupSummary } from '../store';
import {
  BIO_KEY,
  bioEnabled,
  bioEnroll,
  bioSupported,
  PIN_KEY,
  pinHash,
  pinIsSet,
} from './Lock';
import DropSelect from './DropSelect';
import {
  CATEGORIES,
  currentMonthKey,
  fmtMoney,
  monthKey,
  shiftMonth,
} from '../utils';

const PRESET_CURRENCIES = ['₹', '$', '€', '£', '¥', 'د.إ', 'RM', 'R'];
const THEME_ORDER = ['system', 'light', 'dark'] as const;
const THEME_ICON = { system: '🌓', light: '☀️', dark: '🌙' };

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
  const [msg, setMsg] = useState('');
  const [nameEdit, setNameEdit] = useState(false);
  const [curOpen, setCurOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [pending, setPending] = useState<{
    text: string;
    summary: BackupSummary;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [bCat, setBCat] = useState(CATEGORIES[0]);
  const [bAmt, setBAmt] = useState('');
  const [pinSet, setPinSet] = useState(pinIsSet);
  const [pinCur, setPinCur] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [bioOn, setBioOn] = useState(bioEnabled);
  const [bioOk, setBioOk] = useState(false);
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
    bioSupported().then(setBioOk);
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

  const budgetList = Object.keys(settings.budgets).filter(
    (cat) => settings.budgets[cat]
  );

  const autoBudgets = () => {
    const months = [1, 2, 3].map((i) => shiftMonth(currentMonthKey(), -i));
    const acc = new Map<string, number>();
    for (const e of expenses) {
      const k = monthKey(e.date);
      if (months.includes(k))
        acc.set(e.category, (acc.get(e.category) ?? 0) + e.amount);
    }
    if (!acc.size) {
      setMsg('No expenses in the last 3 months to base budgets on.');
      return;
    }
    const budgets = { ...settings.budgets };
    acc.forEach((sum, cat) => {
      budgets[cat] = Math.ceil((sum / months.length) * 1.1 / 100) * 100;
    });
    setSettings({ ...settings, budgets });
    setMsg(
      `Budgets set for ${acc.size} categories from your 3-month average (+10% buffer).`
    );
  };

  const savePin = async () => {
    if (
      pinSet &&
      (await pinHash(pinCur)) !== localStorage.getItem(PIN_KEY)
    ) {
      setMsg('Current PIN is wrong.');
      return;
    }
    if (pinNew) {
      if (!/^\d{4,6}$/.test(pinNew)) {
        setMsg('PIN must be 4–6 digits.');
        return;
      }
      localStorage.setItem(PIN_KEY, await pinHash(pinNew));
      setPinSet(true);
      setMsg('PIN set — the app locks on next open.');
    } else if (pinSet) {
      localStorage.removeItem(PIN_KEY);
      setPinSet(false);
      setMsg('Lock removed.');
    }
    setPinCur('');
    setPinNew('');
  };

  const download = (name = 'mybudget-backup') => {
    localStorage.setItem('mybudget-last-backup', String(Date.now()));
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const shareBackup = async () => {
    localStorage.setItem('mybudget-last-backup', String(Date.now()));
    const file = new File(
      [exportData()],
      `mybudget-backup-${new Date().toISOString().slice(0, 10)}.json`,
      { type: 'application/json' }
    );
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'My Budget backup' });
        return;
      }
    } catch {
      return; // user cancelled the share sheet
    }
    download(); // no file-share support — plain download instead
  };

  const onImport = (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    f.text().then((text) => {
      const summary = summarizeBackup(text);
      if (!summary) setMsg('Invalid backup file.');
      else {
        setMsg('');
        setPending({ text, summary });
      }
    });
    ev.target.value = '';
  };

  const confirmImport = () => {
    if (!pending) return;
    // keep the current device data recoverable before overwriting
    download('mybudget-pre-import');
    setMsg(
      importData(pending.text)
        ? 'Backup imported — a copy of your previous data was downloaded first.'
        : 'Import failed.'
    );
    setPending(null);
  };

  const summaryBits = (s: BackupSummary) =>
    [
      s.expenses && `${s.expenses} expenses`,
      s.incomes && `${s.incomes} incomes`,
      s.emis && `${s.emis} EMIs`,
      s.goals && `${s.goals} goals`,
      s.recurring && `${s.recurring} recurring`,
      s.lents && `${s.lents} lend/borrow`,
      s.settings && 'settings',
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="settings">
      <div className="prof-head">
        {nameEdit ? (
          <input
            className="page-title name-edit"
            aria-label="Display name — shown in your home greeting"
            placeholder="Guest"
            value={settings.name ?? ''}
            autoFocus
            onChange={(e) =>
              setSettings({ ...settings, name: e.target.value })
            }
            onBlur={() => setNameEdit(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape')
                setNameEdit(false);
            }}
          />
        ) : (
          <h2
            className="page-title prof-name"
            title="Tap to edit your name"
            onClick={() => setNameEdit(true)}
          >
            {settings.name?.trim() || 'Guest'}
            <span className="name-pen" aria-hidden="true">
              ✎
            </span>
          </h2>
        )}
        <div className="prof-tools">
          <button
            className="pill"
            onClick={() => {
              const cur = settings.theme ?? 'system';
              const next =
                THEME_ORDER[
                  (THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length
                ];
              setSettings({ ...settings, theme: next });
            }}
            title={`Theme: ${settings.theme ?? 'system'} — tap to change`}
            aria-label="Switch theme"
          >
            {THEME_ICON[settings.theme ?? 'system']}
          </button>
          <div className="cur-anchor">
          <button
            className="pill cur-btn"
            onClick={() => setCurOpen((o) => !o)}
          >
            {settings.currency} ▾
          </button>
          {curOpen && (
            <>
              <div
                className="picker-overlay"
                onClick={() => setCurOpen(false)}
              />
              <div className="cur-pop">
                <input
                  className="cur-input"
                  value={settings.currency}
                  maxLength={4}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      currency: e.target.value || '₹',
                    })
                  }
                />
                <div className="cur-presets">
                  {PRESET_CURRENCIES.map((p) => (
                    <button
                      key={p}
                      className={
                        settings.currency === p ? 'pill active' : 'pill'
                      }
                      onClick={() => {
                        setSettings({ ...settings, currency: p });
                        setCurOpen(false);
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          </div>
          <div className="cur-anchor">
            <button
              className="pill"
              onClick={() => setLockOpen((o) => !o)}
              title={
                pinSet
                  ? 'App lock: PIN set'
                  : 'App lock: off — tap to set a PIN'
              }
              aria-label="App lock settings"
            >
              {pinSet ? '🔒' : '🔓'}
            </button>
            {lockOpen && (
              <>
                <div
                  className="picker-overlay"
                  onClick={() => setLockOpen(false)}
                />
                <div className="cur-pop lock-pop">
                  <p className="muted small">
                    {pinSet
                      ? 'PIN required to open the app on this device.'
                      : 'Optional PIN gate — hides your numbers until unlocked.'}
                  </p>
                  <div className="form">
                    {pinSet && (
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Current PIN"
                        value={pinCur}
                        onChange={(e) =>
                          setPinCur(e.target.value.replace(/\D/g, ''))
                        }
                      />
                    )}
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder={
                        pinSet
                          ? 'New PIN (blank removes the lock)'
                          : 'New PIN (4–6 digits)'
                      }
                      value={pinNew}
                      onChange={(e) =>
                        setPinNew(e.target.value.replace(/\D/g, ''))
                      }
                    />
                    {!pinSet && pinNew.length >= 4 && (
                      <div>
                        <p className="dupe-msg">
                          A forgotten PIN can't be recovered — it would
                          wipe everything.
                        </p>
                        <button
                          className="btn mini"
                          onClick={() => download()}
                          style={{ marginTop: 6 }}
                        >
                          Download backup first
                        </button>
                      </div>
                    )}
                    <div className="btn-row">
                      <button className="btn" onClick={savePin}>
                        {pinSet ? 'Save' : 'Set lock'}
                      </button>
                    </div>
                    {bioOk && pinSet && (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={bioOn}
                          onChange={async (e) => {
                            if (e.target.checked) {
                              const ok = await bioEnroll();
                              setBioOn(ok);
                              setMsg(
                                ok
                                  ? 'Fingerprint unlock on — PIN stays as fallback.'
                                  : 'Fingerprint not available here.'
                              );
                            } else {
                              localStorage.removeItem(BIO_KEY);
                              setBioOn(false);
                              setMsg('Fingerprint unlock off.');
                            }
                          }}
                        />
                        Fingerprint unlock
                      </label>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {msg && <p className="muted small">{msg}</p>}

      {pending && (
        <div className="card">
          <p className="muted small">
            <strong>Import this backup?</strong>
            <br />
            {summaryBits(pending.summary)}
          </p>
          <p className="dupe-msg">
            Importing replaces ALL current data on this device — a backup of
            the current data will be downloaded first.
          </p>
          <div className="btn-row">
            <button className="btn" onClick={confirmImport}>
              Import
            </button>
            <button
              className="btn secondary"
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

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

      <details className="card collapse">
        <summary>
          <h3>Category budgets</h3>
        </summary>
        <p className="muted small">Monthly limit per category.</p>
        <form className="budget-form" onSubmit={addBudget}>
          <DropSelect
            value={bCat}
            onChange={setBCat}
            options={[...CATEGORIES]}
            ariaLabel="Budget category"
          />
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder={`Limit (${settings.currency})`}
            value={bAmt}
            onChange={(e) => setBAmt(e.target.value)}
            required
          />
          <button className="btn mini" type="submit">
            Set
          </button>
        </form>
        <button
          className="btn secondary mini auto-budget"
          onClick={autoBudgets}
        >
          Auto-set from 3-mo avg
        </button>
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

      <details className="card collapse">
        <summary>
          <h3>Data</h3>
        </summary>
        <p className="muted small">
          Data is stored only on this device. Export a backup to move it
          elsewhere.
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
          <button
            className="btn secondary"
            onClick={() =>
              import('../report').then((r) =>
                r.downloadCsv({
                  expenses,
                  incomes,
                  emis,
                  goals,
                  recurring,
                  lents,
                  settings,
                })
              )
            }
          >
            Export CSV
          </button>
          <button className="btn secondary" onClick={() => download()}>
            Export backup
          </button>
          <button
            className="btn secondary"
            title="Send the JSON backup to Drive, WhatsApp, mail…"
            onClick={shareBackup}
          >
            Share backup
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
    </div>
  );
}
