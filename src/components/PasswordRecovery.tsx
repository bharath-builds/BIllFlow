import { useState, type FormEvent } from 'react';
import { cancelPasswordRecovery, updatePassword, useCloud } from '../cloud/sync';
import { toast } from '../state/store';
import { Sheet } from './ui';

/** Opened from a password-reset email: set a new password, then carry on as normal. */
export function PasswordRecovery() {
  const cloud = useCloud();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const err = await updatePassword(password);
    setBusy(false);
    if (err) return setError(err);
    setPassword('');
    toast('Password changed.', 'success');
  };
  return (
    <Sheet open={Boolean(cloud.recovering)} onClose={cancelPasswordRecovery} eyebrow="Account" title="Set a new password">
      <form onSubmit={(e) => void submit(e)} className="space-y-4 pb-2" data-testid="password-recovery">
        <label className="block text-sm font-medium text-ink-2">
          New password
          <input className="field mt-1.5" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        </label>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : 'Save new password'}
        </button>
      </form>
    </Sheet>
  );
}
