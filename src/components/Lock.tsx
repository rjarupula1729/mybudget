import { useEffect, useState, type FormEvent } from 'react';

export const PIN_KEY = 'mb:pin';
export const BIO_KEY = 'mb:bio-cred';

export const pinIsSet = () => !!localStorage.getItem(PIN_KEY);
export const bioEnabled = () => !!localStorage.getItem(BIO_KEY);

// platform biometrics (fingerprint/face) via WebAuthn — gates the lock
// screen the same way the PIN does; no server, assertion stays on-device
export const bioSupported = async () => {
  try {
    return (
      typeof PublicKeyCredential !== 'undefined' &&
      !!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
};

const b64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) =>
  Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)).buffer;

export async function bioEnroll(): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'My Budget' },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: 'owner',
          displayName: 'Owner',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;
    if (cred?.rawId) {
      localStorage.setItem(BIO_KEY, b64(cred.rawId));
      return true;
    }
  } catch {
    /* user cancelled or unsupported */
  }
  return false;
}

export async function bioVerify(): Promise<boolean> {
  const id = localStorage.getItem(BIO_KEY);
  if (!id) return false;
  try {
    const a = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [
          { type: 'public-key', id: unb64(id) },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return !!a;
  } catch {
    return false;
  }
}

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
  const bio = bioEnabled();

  // fingerprint enabled → offer it first, PIN stays as fallback
  useEffect(() => {
    if (bio) bioVerify().then((ok) => ok && onUnlock());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        {bio && (
          <button
            type="button"
            className="btn"
            style={{ marginBottom: 8 }}
            onClick={async () => {
              if (await bioVerify()) onUnlock();
            }}
          >
            🔓 Unlock with fingerprint
          </button>
        )}
        <p className="muted small">
          {bio ? 'Or enter PIN' : 'Enter PIN to unlock'}
        </p>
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
