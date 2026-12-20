import { useState, type FormEvent } from 'react';

export const PIN_KEY = 'mb:pin';

export const pinIsSet = () => !!localStorage.getItem(PIN_KEY);

// salted hash of the PIN — a screen deterrent, not encryption
export async function pinHash(pin: string): Promise<string> {
  const salted = `mb:${pin}`;
  if (crypto.subtle) {
    const b = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(salted)
    );
    return [...new Uint8Array(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('');
  }
  // non-secure-context fallback — FNV-1a
  let h = 0x811c9dc5;
  for (const ch of salted) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `f${h.toString(16)}`;
}

export default function Lock({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if ((await pinHash(pin)) === localStorage.getItem(PIN_KEY)) onUnlock();
    else {
      setErr(true);
      setPin('');
      window.setTimeout(() => setErr(false), 800);
    }
  };

  return (
    <div className="lock-wrap">
      <form
        className={`card lock-card${err ? ' lock-err' : ''}`}
        onSubmit={submit}
      >
        <h1 className="lock-title">My Budget</h1>
        <p className="muted small">Enter PIN to unlock</p>
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          aria-label="PIN"
        />
        <button className="btn" type="submit" disabled={pin.length < 4}>
          Unlock
        </button>
        {err && <p className="dupe-msg">Wrong PIN.</p>}
      </form>
    </div>
  );
}
