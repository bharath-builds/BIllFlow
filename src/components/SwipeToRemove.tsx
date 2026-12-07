import { useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { haptic } from '../utils/haptic';

const THRESHOLD = 96;

/**
 * Swipe a row left with a finger to remove it — the quick way at a busy counter. Touch only:
 * mouse and keyboard users keep the visible remove button, and vertical scrolling is untouched.
 * Inputs and buttons inside the row never start a swipe.
 */
export function SwipeToRemove({ onRemove, children }: { onRemove: () => void; children: ReactNode }) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const locked = useRef<'x' | 'y' | null>(null);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const armed = dx <= -THRESHOLD;

  const reset = () => {
    start.current = null;
    locked.current = null;
    setDx(0);
  };

  return (
    <div className="relative overflow-hidden">
      <div
        className={`absolute inset-0 flex items-center justify-end gap-2 pr-6 text-sm font-medium text-white transition-colors ${armed ? 'bg-danger' : 'bg-danger/70'}`}
        aria-hidden
        style={{ opacity: dx < 0 || leaving ? 1 : 0 }}
      >
        <Trash2 size={18} /> {armed ? 'Release to remove' : 'Remove'}
      </div>
      <div
        className="relative bg-paper"
        style={{
          transform: `translateX(${leaving ? -110 : 0}%) translateX(${leaving ? 0 : dx}px)`,
          transition: start.current ? 'none' : 'transform 220ms var(--ease-out)',
          touchAction: 'pan-y',
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('input,button,select,a')) return;
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s || s.id !== e.pointerId) return;
          const mx = e.clientX - s.x;
          const my = e.clientY - s.y;
          if (!locked.current && Math.hypot(mx, my) > 8) locked.current = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
          if (locked.current !== 'x') return;
          const next = Math.min(0, mx);
          if ((next <= -THRESHOLD) !== (dx <= -THRESHOLD)) haptic(6);
          setDx(next);
        }}
        onPointerUp={() => {
          if (armed) {
            setLeaving(true);
            haptic(12);
            setTimeout(onRemove, 200);
          }
          reset();
        }}
        onPointerCancel={reset}
      >
        {children}
      </div>
    </div>
  );
}
