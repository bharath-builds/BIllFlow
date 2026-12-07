import { useEffect, useState } from 'react';
import { Cloud, CloudOff, HardDrive, Loader2 } from 'lucide-react';
import { useCloud } from '../cloud/sync';
import { useStore } from '../state/store';
import { formatTime } from '../utils/time';

export function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/**
 * Where the books are right now. Never says "backed up" when the data is only on this phone.
 */
export function SyncBadge({ className = '' }: { className?: string }) {
  const cloud = useCloud();
  const scope = useStore((s) => s.scope);
  const online = useOnline();
  let icon = <HardDrive size={14} aria-hidden />;
  let text = 'Saved on this phone only';
  let tone = 'text-ink-3';
  if (scope === 'demo') text = 'Sample shop · saved on this phone';
  else if (cloud.shopId === scope) {
    if (!online) {
      icon = <CloudOff size={14} aria-hidden />;
      text = 'Offline · saved on phone, will back up when online';
      tone = 'text-amber';
    } else if (cloud.status === 'syncing') {
      icon = <Loader2 size={14} className="animate-spin" aria-hidden />;
      text = 'Backing up…';
    } else if (cloud.status === 'error') {
      icon = <CloudOff size={14} aria-hidden />;
      text = 'Not backed up yet · saved on phone';
      tone = 'text-amber';
    } else if (cloud.lastSyncAt) {
      icon = <Cloud size={14} aria-hidden />;
      text = `Backed up ${formatTime(cloud.lastSyncAt)}`;
      tone = 'text-emerald';
    } else {
      text = 'Saved on phone · backup waiting';
    }
  }
  return (
    <p className={`inline-flex items-center gap-1.5 text-xs ${tone} ${className}`} role="status" data-testid="sync-badge">
      {icon}
      {text}
    </p>
  );
}
