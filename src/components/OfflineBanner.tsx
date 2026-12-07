import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnline } from './SyncBadge';
import { useStore } from '../state/store';

/** What still works offline, in the shop's language (other languages read English). */
const TEXT: Record<string, string> = {
  en: 'Offline. Bills and udhaar still save on this phone. Voice works through this computer\'s offline speech engine; if it is off, type instead. Backup syncs when the internet returns.',
  hi: 'Internet nahi hai. Bill aur udhaar isi phone par save ho rahe hain. Awaaz is computer ke offline engine se chalegi; woh band ho to type kijiye. Internet aate hi backup ho jayega.',
  te: 'ఇంటర్నెట్ లేదు. బిల్లులు, ఉద్ధార్ ఈ ఫోన్‌లోనే సేవ్ అవుతాయి. వాయిస్ ఈ కంప్యూటర్ ఆఫ్‌లైన్ ఇంజిన్‌తో పనిచేస్తుంది; అది ఆగి ఉంటే టైప్ చేయండి. ఇంటర్నెట్ రాగానే బ్యాకప్ అవుతుంది.',
};

/**
 * A calm line at the top when the phone has been offline for a few seconds. Billing keeps
 * working offline, so this reassures rather than warns; it waits out brief signal drops.
 */
export function OfflineBanner() {
  const online = useOnline();
  const lang = useStore((st) => st.data.settings.lang);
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
      {TEXT[lang] ?? TEXT.en}
    </div>
  );
}
