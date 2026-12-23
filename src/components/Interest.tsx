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
  const [mode, setMode] = useState<'si' | 'ci'>('si');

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
    mode && p > 0 && days >= 0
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
            {shareTitle && (
              <button
                className="btn icon"
                style={{ marginLeft: 6 }}
                onClick={shareMsg}
                aria-label="Share on WhatsApp"
                title="Share on WhatsApp"
              >
                <svg
                  viewBox="0 0 448 512"
                  width="15"
                  height="15"
                  fill="#25d366"
                  aria-hidden="true"
                >
                  <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
                </svg>
              </button>
            )}
          </>
        ) : (
          'Set rate + pay date, pick Simple or Compound.'
        )}
      </div>
    </div>
  );
}
