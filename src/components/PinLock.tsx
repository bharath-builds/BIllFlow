import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { checkPin, markUnlocked } from '../state/pin';
import { useStore } from '../state/store';
import { Wordmark } from './Wordmark';

/** Shown on opening the app when the owner set a PIN. */
export function PinLock({ onUnlock }: { onUnlock: () => void }) {
  const scope = useStore((s) => s.scope);
  const shop = useStore((s) => s.data.settings.shopName);
  const stored = useStore((s) => s.data.settings.pinHash);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stored) return onUnlock();
    if (await checkPin(pin, scope, stored)) {
      markUnlocked(scope);
      onUnlock();
    } else {
      setTries(tries + 1);
      setPin('');
      setError(tries >= 2 ? 'Wrong PIN. If you forgot it, restore from your backup on a fresh install.' : 'Wrong PIN. Try again.');
    }
  };
  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-6">
      <form onSubmit={submit} className="w-full max-w-xs text-center" data-testid="pin-lock">
        <div className="flex justify-center"><Wordmark /></div>
        <p className="mt-2 text-ink-3">{shop}</p>
        <p className="mt-8 flex items-center justify-center gap-2 text-ink-2">
          <Lock size={18} aria-hidden /> Enter owner PIN
        </p>
        <input
          className="field num mt-3 text-center text-2xl tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          aria-label="Owner PIN"
          autoFocus
          data-testid="pin-input"
        />
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        <button type="submit" className="btn btn-primary mt-4 w-full" disabled={pin.length < 4}>
          Unlock
        </button>
      </form>
    </main>
  );
}
