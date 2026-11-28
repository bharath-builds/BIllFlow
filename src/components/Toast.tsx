import { useEffect, useState } from 'react';
import { useStore } from '../state/store';

export function Toast() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!toast) return;
    setVisible(toast.id);
    const t = setTimeout(() => setVisible(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  const show = toast && visible === toast.id;
  const tone = toast?.tone === 'error' ? 'bg-danger text-white' : toast?.tone === 'success' ? 'bg-emerald-deep text-white' : 'bg-ink text-paper';
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4" role="status" aria-live="polite">
      {show && <p className={`anim-rise rounded-full px-5 py-3 text-sm font-medium shadow-soft ${tone}`}>{toast.message}</p>}
    </div>
  );
}
