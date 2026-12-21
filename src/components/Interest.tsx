import { useState } from 'react';
import { fmtMoney, todayISO, waCard } from '../utils';
import { shareDueImage } from '../shareCard';

interface Props {
  principal: number; // default base — the outstanding amount
  since: string; // ISO date — the lent/borrowed date
  currency: string;
  defaultRate?: number; // prefills the %/yr field when the lent has a rate
  shareTitle?: string; // card title — enables the Share button
  shareRows?: [string, string][]; // statement rows before interest
  borrowed?: boolean; // flips the closing line to "I'll settle…"
}

const DAY = 86_400_000;

// elapsed span → friendly label ("45 days", "~3 months", "~2 years")
function spanLabel(days: number): string {
  if (days < 60) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 730)
    return `~${(days / 30.44).toFixed(1).replace(/\.0$/, '')} months`;
  return `~${(days / 365).toFixed(1).replace(/\.0$/, '')} years`;
}

export default function InterestCalc({
  principal,
  since,
  currency: c,
  defaultRate,
  shareTitle,
  shareRows,
  borrowed,
}: Props) {
  const [amt, setAmt] = useState(String(principal));
  const [rate, setRate] = useState(
    defaultRate ? String(defaultRate) : ''
  );
  const [payDate, setPayDate] = useState(todayISO());
  const [mode, setMode] = useState<'si' | 'ci' | null>(null);

  const p = parseFloat(amt);
  // blank/invalid rate → 0% — friendly lend/borrow, principal only
  const r = Math.max(0, parseFloat(rate) || 0);
  const days = Math.floor(
    (new Date(payDate + 'T00:00:00').getTime() -
      new Date(since + 'T00:00:00').getTime()) /
      DAY
  );
  const years = days / 365;
  const res =
    mode && p > 0 && days > 0
      ? {
          i:
            mode === 'si'
              ? (p * r * (days / 30)) / 1200 // 30-day months
              : p * (Math.pow(1 + r / 100, years) - 1),
          days,
        }
      : null;

  const shareMsg = () => {
    if (!res || !shareTitle) return;
    const withInterest = res.i > 0;
    const monthly = r / 12;
    const monthlyStr = Number.isInteger(monthly)
      ? `${monthly}`
      : monthly.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    // 30-day months elapsed + leftover days
    const months = Math.floor(days / 30);
    const remDays = days - months * 30;
    const perMonth = (p * r) / 1200;
    const interestRows: [string, string][] = [];
    if (withInterest) {
      interestRows.push(['Rate', `₹${monthlyStr} / ₹100 / month`]);
      if (mode === 'si')
        interestRows.push(['Per month', fmtMoney(perMonth, c)]);
    }
    interestRows.push(['Calc till', payDate]);
    if (withInterest && mode === 'si') {
      if (months > 0)
        interestRows.push([
          `${months} mo interest`,
          fmtMoney(perMonth * months, c),
        ]);
      if (remDays > 0)
        interestRows.push([
          `${remDays} day${remDays === 1 ? '' : 's'} interest`,
          fmtMoney((perMonth / 30) * remDays, c),
        ]);
    }
    if (withInterest) interestRows.push(['Interest', fmtMoney(res.i, c)]);
    const rows: [string, string][] = [
      ...(shareRows ?? []),
      ...interestRows,
    ];
    const total: [string, string] = [
      'TOTAL TO PAY',
      fmtMoney(p + res.i, c),
    ];
    const note = borrowed
      ? "I'll settle this soon."
      : 'Please settle when you can.';
    shareDueImage(
      {
        title: shareTitle,
        rows,
        total,
        note,
        fileName: 'due-statement.png',
      },
      waCard(shareTitle, rows, total, note)
    );
  };

  return (
    <div className="intcalc">
      <div className="intcalc-row">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="1"
          value={amt}
          onChange={(e) => setAmt(e.target.value)}
          placeholder={`Amount (${c})`}
          aria-label="Principal"
        />
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.1"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          placeholder="%/yr"
          aria-label="Interest rate per year"
        />
        <input
          type="date"
          value={payDate}
          min={since}
          onChange={(e) => setPayDate(e.target.value)}
          aria-label="Pay date"
        />
      </div>
      <div className="chart-toggle intcalc-actions">
        <button
          className={`ct-btn${mode === 'si' ? ' active' : ''}`}
          onClick={() => setMode('si')}
        >
          Simple
        </button>
        <button
          className={`ct-btn${mode === 'ci' ? ' active' : ''}`}
          onClick={() => setMode('ci')}
        >
          Compound
        </button>
      </div>
      <div className="muted small">
        {res ? (
          <>
            Interest {fmtMoney(res.i, c)} · total {fmtMoney(p + res.i, c)}{' '}
            over {spanLabel(res.days)}
            {r === 0 && ' · friendly'}
            {mode === 'ci' && r > 0 && ' (compounded yearly)'}
          </>
        ) : (
          'Set rate + pay date, pick Simple or Compound.'
        )}
      </div>
      {res && shareTitle && (
        <button
          className="btn mini"
          style={{ marginTop: 6 }}
          onClick={shareMsg}
        >
          Share on WhatsApp
        </button>
      )}
    </div>
  );
}
