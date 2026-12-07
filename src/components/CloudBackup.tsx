import { useState } from 'react';
import { Cloud, CloudOff, LogOut, RefreshCw, Store } from 'lucide-react';
import { openMyShop, signIn, signOut, syncNow, useCloud } from '../cloud/sync';
import { useStore } from '../state/store';

/** Settings card: account and cloud backup status for this shop. */
export function CloudBackup() {
  const cloud = useCloud();
  const scope = useStore((s) => s.scope);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (cloud.status === 'unconfigured') {
    return (
      <section className="card mt-5 p-5 md:p-6" aria-labelledby="cloud-title" data-testid="cloud-backup">
        <h2 id="cloud-title" className="flex items-center gap-2 h-section">
          <CloudOff size={20} aria-hidden /> Account and backup
        </h2>
        <p className="mt-2 text-sm text-ink-3">Accounts are not set up in this build. Your books are saved on this phone only — export them regularly.</p>
      </section>
    );
  }

  const when = cloud.lastSyncAt ? new Date(cloud.lastSyncAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : null;
  const onDemo = scope === 'demo';

  return (
    <section className="card mt-5 p-5 md:p-6" aria-labelledby="cloud-title" data-testid="cloud-backup">
      <h2 id="cloud-title" className="flex items-center gap-2 h-section">
        <Cloud size={20} aria-hidden /> Account and backup
      </h2>

      {cloud.status === 'signed_out' ? (
        <>
          <p className="mt-2 text-sm text-ink-3">Sign in to open your shop and keep a safe copy of your bills, customers and udhaar.</p>
          <form
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setNote(await signIn(email.trim(), password));
              setBusy(false);
            }}
          >
            <label className="block text-sm font-medium text-ink-2" htmlFor="cloud-email">
              Email
            </label>
            <input id="cloud-email" className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className="block text-sm font-medium text-ink-2" htmlFor="cloud-password">
              Password
            </label>
            <input id="cloud-password" className="field" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Sign in
              </button>
              <a className="inline-flex min-h-11 items-center text-sm font-medium text-emerald underline-offset-4 hover:underline" href="#/welcome">
                New here? Create an account
              </a>
            </div>
          </form>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-2">
            Signed in as <span className="font-medium text-ink">{cloud.fullName || cloud.email}</span>
            {cloud.fullName && <span className="text-ink-3"> · {cloud.email}</span>}
          </p>
          <p className="mt-1 text-sm text-ink-3" data-testid="cloud-status" role="status">
            {cloud.status === 'no_shop'
              ? 'No shop set up for this account yet.'
              : onDemo
                ? 'You are looking at the sample shop. It is not backed up.'
                : cloud.status === 'syncing'
                  ? 'Backing up…'
                  : cloud.status === 'error'
                    ? cloud.message
                    : when
                      ? `Backed up at ${when}`
                      : 'Backup on'}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {cloud.status === 'no_shop' && (
              <a className="btn btn-primary" href="#/welcome">
                <Store size={18} aria-hidden /> Set up my shop
              </a>
            )}
            {onDemo && cloud.shopId && (
              <button className="btn btn-primary" type="button" onClick={() => void openMyShop()}>
                <Store size={18} aria-hidden /> Open my shop
              </button>
            )}
            {!onDemo && cloud.shopId && (
              <button className="btn btn-outline" type="button" disabled={cloud.status === 'syncing'} onClick={() => void syncNow()}>
                <RefreshCw size={18} aria-hidden /> Back up now
              </button>
            )}
            <button className="btn btn-outline" type="button" onClick={() => void signOut()}>
              <LogOut size={18} aria-hidden /> Sign out
            </button>
          </div>
        </>
      )}
      {note && <p className="mt-3 text-sm text-danger">{note}</p>}
    </section>
  );
}
