import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useStore } from '../state/store';

const ICON = { error: AlertCircle, success: CheckCircle2, info: Info } as const;

/**
 * Short confirmations fade on their own. Errors stay until closed (or replaced), so a failed
 * save is never gone before the shopkeeper looks up from the counter.
 */
export function Toast() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState<number | null>(null);
  const isError = toast?.tone === 'error';
  useEffect(() => {
    if (!toast) return;
    setVisible(toast.id);
    if (toast.tone === 'error') return;
    const t = setTimeout(() => setVisible(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);
  const show = toast && visible === toast.id;
  const tone = isError ? 'bg-danger text-white' : toast?.tone === 'success' ? 'bg-emerald-deep text-white' : 'bg-ink text-paper';
  const Icon = ICON[(toast?.tone as keyof typeof ICON) ?? 'info'] ?? Info;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-[60] flex justify-center px-4" role="status" aria-live={isError ? 'assertive' : 'polite'}>
      {show && (
        <div className={`anim-rise pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl py-3 pr-2 pl-4 text-[0.95rem] font-medium shadow-soft ${tone}`} data-testid="toast">
          <Icon size={19} className="mt-0.5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 pr-2">{toast.message}</p>
          {isError && (
            <button type="button" className="-my-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-white/15" onClick={() => setVisible(null)} aria-label="Dismiss">
              <X size={17} aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
