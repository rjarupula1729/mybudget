import { useState } from 'react';
import { currentMonthKey, monthLabel, shiftMonth } from '../utils';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function MonthNav({
  month,
  earliest,
  onChange,
}: {
  month: string; // 'yyyy-mm'
  earliest?: string; // earliest month key with data
  onChange: (m: string) => void;
}) {
  const cur = currentMonthKey();
  const curYear = Number(cur.slice(0, 4));
  const curMonth = Number(cur.slice(5, 7));
  const firstYear = Math.min(
    earliest ? Number(earliest.slice(0, 4)) : curYear,
    curYear - 4
  );

  const [open, setOpen] = useState(false);
  const [pickYear, setPickYear] = useState(curYear);

  return (
    <div className="monthnav">
      <button
        className="btn ghost"
        onClick={() => onChange(shiftMonth(month, -1))}
        aria-label="Previous month"
      >
        ‹
      </button>
      <div className="month-pick">
        <button
          className="month-btn"
          onClick={() => {
            setPickYear(Number(month.slice(0, 4)));
            setOpen((o) => !o);
          }}
          aria-label="Select month"
          aria-expanded={open}
        >
          {monthLabel(month)}
        </button>
        {open && (
          <>
            <div
              className="picker-overlay"
              onClick={() => setOpen(false)}
            />
            <div className="picker">
              <div className="picker-head">
                <button
                  onClick={() => setPickYear((p) => p - 1)}
                  disabled={pickYear <= firstYear}
                  aria-label="Previous year"
                >
                  ‹
                </button>
                <span>{pickYear}</span>
                <button
                  onClick={() => setPickYear((p) => p + 1)}
                  disabled={pickYear >= curYear}
                  aria-label="Next year"
                >
                  ›
                </button>
              </div>
              <div className="picker-grid">
                {MONTH_SHORT.map((n, i) => {
                  const key = `${pickYear}-${String(i + 1).padStart(2, '0')}`;
                  const disabled =
                    pickYear === curYear && i + 1 > curMonth;
                  return (
                    <button
                      key={key}
                      className={key === month ? 'pick active' : 'pick'}
                      disabled={disabled}
                      onClick={() => {
                        onChange(key);
                        setOpen(false);
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
      <button
        className="btn ghost"
        onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="Next month"
        disabled={month >= cur}
      >
        ›
      </button>
    </div>
  );
}
