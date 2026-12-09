import { useState } from 'react';
import type { DaySales } from '../domain/reports';
import { useStore } from '../state/store';
import type { CurrencyCode } from '../types';
import { currencySymbol, digitalMethodLabel, formatMoney } from '../utils/money';
import { formatDayLabel, shortWeekday } from '../utils/time';

/** Multi-day sales bar chart built from stored bills with interactive day inspection and currency parity. */
export function SalesChart({ days, currency: propCurrency, compact = false }: { days: DaySales[]; currency?: CurrencyCode; compact?: boolean }) {
  const storeCurrency = useStore((s) => s.data.settings.currency ?? 'INR');
  const currency = propCurrency ?? storeCurrency;
  const symbol = currencySymbol(currency);
  const [activeIdx, setActiveIdx] = useState<number>(days.length - 1);

  const max = Math.max(...days.map((d) => d.salesPaise), 1);
  const safeIdx = Math.min(Math.max(0, activeIdx), Math.max(0, days.length - 1));
  const selected = days[safeIdx];
  const now = Date.now();
  const compactAmount = (paise: number) => {
    if (!paise) return '';
    const formatted = formatMoney(paise, currency);
    return formatted.startsWith(symbol) ? formatted.slice(symbol.length).trim() : formatted;
  };

  return (
    <figure className="select-none">
      {selected && (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-ivory/80 px-3.5 py-2 text-sm">
          <span className="font-medium text-ink-2">
            {safeIdx === days.length - 1 ? 'Today' : formatDayLabel(selected.day, now)}
          </span>
          <span className="num text-ink">
            <span className="font-semibold">{formatMoney(selected.salesPaise, currency)}</span>
            <span className="ml-2 text-xs text-ink-3">
              {selected.billCount} {selected.billCount === 1 ? 'bill' : 'bills'}
            </span>
          </span>
        </div>
      )}
      <div
        className={`flex ${compact ? 'h-28' : 'h-40'} items-end gap-1.5 sm:gap-2`}
        role="img"
        aria-label={`Sales for the last ${days.length} days: ${days.map((d) => `${shortWeekday(d.day)} ${formatMoney(d.salesPaise, currency)}`).join(', ')}`}
      >
        {days.map((d, i) => {
          const isToday = i === days.length - 1;
          const isSelected = i === safeIdx;
          const h = d.salesPaise ? Math.max(8, Math.round((d.salesPaise / max) * 100)) : 3;
          return (
            <button
              key={d.day}
              type="button"
              onClick={() => setActiveIdx(i)}
              onMouseEnter={() => setActiveIdx(i)}
              aria-label={`${shortWeekday(d.day)}: ${formatMoney(d.salesPaise, currency)}, ${d.billCount} bills`}
              className="group flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-1 rounded-lg focus-visible:outline-2"
            >
              {!compact && days.length <= 10 && (
                <span className={`num truncate text-[0.68rem] transition-colors ${isSelected || isToday ? 'font-medium text-ink' : 'text-ink-3'}`}>
                  {compactAmount(d.salesPaise)}
                </span>
              )}
              <div
                className={`w-full max-w-10 rounded-t-lg transition-colors ${
                  isSelected
                    ? 'bg-emerald'
                    : isToday
                      ? 'bg-emerald/75'
                      : d.salesPaise > 0
                        ? 'bg-emerald/30 group-hover:bg-emerald/55'
                        : 'bg-line'
                }`}
                style={{ height: `${h}%` }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5 border-t border-line pt-2 sm:gap-2">
        {days.map((d, i) => {
          const showLabel = days.length <= 10 || i === 0 || i === days.length - 1 || i % 5 === 0;
          const isToday = i === days.length - 1;
          const isSelected = i === safeIdx;
          return (
            <span
              key={d.day}
              className={`flex-1 truncate text-center text-[0.72rem] ${
                isSelected ? 'font-semibold text-ink' : isToday ? 'font-medium text-ink-2' : 'text-ink-3'
              }`}
            >
              {showLabel ? (isToday ? 'Today' : days.length <= 10 ? shortWeekday(d.day) : d.day.slice(8)) : ''}
            </span>
          );
        })}
      </div>
    </figure>
  );
}

/** Stacked horizontal payment mix bar (Cash vs Digital/UPI vs Udhaar) with exact currency amounts. */
export function PaymentMixBar({
  cashPaise,
  upiPaise,
  creditPaise,
  currency,
}: {
  cashPaise: number;
  upiPaise: number;
  creditPaise: number;
  currency: CurrencyCode;
}) {
  const total = cashPaise + upiPaise + creditPaise;
  const digitalLabel = digitalMethodLabel(currency);
  const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
  const segments = [
    { key: 'cash', label: 'Cash', amount: cashPaise, pct: pct(cashPaise), bar: 'bg-emerald', dot: 'bg-emerald' },
    { key: 'upi', label: digitalLabel, amount: upiPaise, pct: pct(upiPaise), bar: 'bg-ink-2', dot: 'bg-ink-2' },
    { key: 'credit', label: 'Udhaar', amount: creditPaise, pct: pct(creditPaise), bar: 'bg-amber', dot: 'bg-amber' },
  ];

  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-sand" role="img" aria-label={`Payment mix: Cash ${pct(cashPaise)}%, ${digitalLabel} ${pct(upiPaise)}%, Udhaar ${pct(creditPaise)}%`}>
        {total > 0 ? (
          segments.map((s) =>
            s.amount > 0 ? (
              <div key={s.key} className={`${s.bar} h-full transition-[width] duration-300`} style={{ width: `${Math.max(2, (s.amount / total) * 100)}%` }} />
            ) : null,
          )
        ) : (
          <div className="h-full w-full bg-sand" />
        )}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        {segments.map((s) => (
          <div key={s.key} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-ink-3">
              <span className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} aria-hidden />
              <span className="truncate">{s.label}</span>
            </dt>
            <dd className="num mt-0.5 truncate font-medium text-ink">
              {formatMoney(s.amount, currency)}
              {total > 0 && <span className="ml-1 font-normal text-ink-3">({s.pct}%)</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
