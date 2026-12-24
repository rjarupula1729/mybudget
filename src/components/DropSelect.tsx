import { useEffect, useRef, useState } from 'react';

type Opt = { value: string; label: string };

/**
 * Custom dropdown — replaces native <select> so the option list stays
 * anchored to the field instead of opening the OS fullscreen picker.
 */
export default function DropSelect({
  value,
  onChange,
  options,
  display,
  ariaLabel,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | Opt)[];
  display?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [maxH, setMaxH] = useState(216);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const opts = options.map((o) =>
    typeof o === 'string' ? { value: o, label: o } : o
  );
  const label =
    display ?? opts.find((o) => o.value === value)?.label ?? value;

  const toggle = () => {
    if (!open && ref.current) {
      const r = ref.current.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      // prefer downward; flip up only when below is cramped
      // and there's clearly more room above
      const flip = below < 150 && above > below;
      setUp(flip);
      setMaxH(
        Math.max(120, Math.min(216, Math.floor(flip ? above : below)))
      );
    }
    setOpen((o) => !o);
  };

  return (
    <div
      className={`ds ${up ? 'up' : ''} ${className}`}
      ref={ref}
    >
      <button
        type="button"
        className="ds-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={toggle}
      >
        <span className="ds-label">{label}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true">
          <path
            d="M1 1l4 4 4-4"
            stroke="currentColor"
            opacity="0.55"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {open && (
        <div
          className="ds-list"
          role="listbox"
          aria-label={ariaLabel}
          style={{ maxHeight: maxH }}
        >
          {opts.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={`ds-opt${o.value === value ? ' sel' : ''}`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
