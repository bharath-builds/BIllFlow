import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnline } from './SyncBadge';

/**
 * A calm line at the top when the phone has been offline for a few seconds. Billing keeps
 * working offline, so this reassures rather than warns; it waits out brief signal drops.
 */
export function OfflineBanner() {
  const online = useOnline();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (online) {
      setShow(false);
      return;
    }
    const t = setTimeout(() => setShow(true), 4000);
    return () => clearTimeout(t);
  }, [online]);
  if (!show) return null;
  return (
    <div className="anim-fade sticky top-0 z-40 flex items-center justify-center gap-2 bg-ink px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-center text-sm text-paper" role="status" data-testid="offline-banner">
      <WifiOff size={16} className="shrink-0" aria-hidden />
      Offline. Bills and udhaar still save on this phone.
    </div>
  );
}
