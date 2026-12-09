import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../state/store';
import type { CurrencyCode } from '../types';
import { formatMoney } from '../utils/money';

/** A money figure in tabular numerals. Amounts are passed in minor units (paise/cents). */
export function Amount({ paise, className = '', signed = false, currency }: { paise: number; className?: string; signed?: boolean; currency?: CurrencyCode }) {
  const activeCurrency = useStore((s) => s.data.settings.currency ?? 'INR');
  const code = currency ?? activeCurrency;
  const text = signed && paise > 0 ? `+${formatMoney(paise, code)}` : formatMoney(paise, code);
  return <span className={`num ${className}`}>{text}</span>;
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    // Actions wrap under the title on narrow phones instead of covering it.
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-8 pb-6 md:pt-10">
      <div className="min-w-0">
        {eyebrow && <Eyebrow className="mb-2 whitespace-nowrap">{eyebrow}</Eyebrow>}
        <h1 className="text-title text-ink md:text-[2.5rem]">{title}</h1>
      </div>
      {children && <div className="flex max-w-full flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Stat({ label, paise, hint, tone = 'default', testId }: { label: string; paise: number; hint?: string; tone?: 'default' | 'emerald' | 'amber'; testId?: string }) {
  const color = tone === 'emerald' ? 'text-emerald' : tone === 'amber' ? 'text-amber' : 'text-ink';
  return (
    <div className="min-w-0">
      <p className="text-sm text-ink-3">{label}</p>
      <p className={`mt-1 text-[1.6rem] leading-tight font-[450] ${color}`} data-testid={testId}>
        <Amount paise={paise} />
      </p>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-sand text-ink-3" aria-hidden>
        {icon}
      </div>
      <p className="font-serif text-2xl text-ink">{title}</p>
      {children && <div className="mt-2 max-w-xs text-ink-3">{children}</div>}
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Accessible modal sheet: bottom sheet on phones, centred panel on larger
 * screens. Traps focus, closes on Escape and returns focus on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  initialFocus,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  initialFocus?: React.RefObject<HTMLElement | null>;
  testId?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Latest onClose without re-running the effect: callers pass a new function every render,
  // and re-running it moved focus out of the input on every keystroke (one word, then the
  // phone keyboard closed). Focus is set only when the sheet opens.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const target = initialFocus?.current ?? panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === 'Tab' && panel.current) {
        const nodes = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
    // initialFocus is a ref object and stable; onClose is read through closeRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="anim-fade absolute inset-0 bg-ink/30" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className="anim-rise relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[1.75rem] border border-line bg-paper shadow-[0_-12px_40px_-16px_rgb(29_27_24/0.25)] md:rounded-[1.75rem] md:shadow-soft"
      >
        <span className="mx-auto mt-2.5 block h-1.5 w-11 shrink-0 rounded-full bg-line-strong md:hidden" aria-hidden />
        <div className="flex items-start justify-between gap-3 px-5 pt-3 pb-3 md:px-6 md:pt-5">
          <div className="min-w-0 pt-1">
            {eyebrow && <Eyebrow className="mb-1">{eyebrow}</Eyebrow>}
            <h2 id={titleId} className="text-[1.75rem] text-ink">
              {title}
            </h2>
          </div>
          <button type="button" className="icon-btn -mr-2 shrink-0" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pb-4 md:px-6">{children}</div>
        {footer && <div className="border-t border-line bg-paper px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6 md:py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Row({ label, value, strong = false, testId }: { label: ReactNode; value: ReactNode; strong?: boolean; testId?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2 ${strong ? 'text-ink' : 'text-ink-2'}`}>
      <span className={strong ? 'font-medium' : ''}>{label}</span>
      <span className={`num ${strong ? 'text-xl font-medium' : ''}`} data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; id: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="font-medium text-ink">
          {label}
        </label>
        {description && <p className="text-sm text-ink-3">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        // The track stays 32 px tall; the invisible ::after area makes the tap target 48 px.
        className={`relative h-8 w-14 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-[''] ${checked ? 'bg-emerald' : 'bg-line-strong shadow-[inset_0_0_0_1.5px_var(--color-ink-3)]'}`}
      >
        <span className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-paper shadow transition-transform ${checked ? 'translate-x-6' : ''}`} />
      </button>
    </div>
  );
}

/**
 * Pick one of a few options (Cash / UPI / Udhaar). A real radio group: arrow keys move the
 * choice, and each option is a 44px target. Use instead of a <select> for 2–4 choices.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  testId,
  className = '',
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  label: string;
  testId?: string;
  className?: string;
}) {
  const enabled = options.filter((o) => !o.disabled);
  const move = (dir: 1 | -1) => {
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + dir + enabled.length) % enabled.length];
    if (next) onChange(next.value);
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      className={`grid gap-1 rounded-full border border-line bg-ivory p-1 ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        move(dir);
        const group = e.currentTarget;
        requestAnimationFrame(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-[0.95rem] font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-35 ${
              on ? 'bg-paper text-ink shadow-[0_1px_2px_rgb(29_27_24/0.08),0_0_0_1px_var(--color-line-strong)]' : 'text-ink-3 hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

