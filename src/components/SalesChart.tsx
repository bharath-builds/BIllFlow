import type { DaySales } from '../domain/reports';
import { formatINR } from '../utils/money';
import { shortWeekday } from '../utils/time';

/** Seven-day sales bars built only from stored bills. Today is emphasised. */
export function SalesChart({ days }: { days: DaySales[] }) {
  const max = Math.max(...days.map((d) => d.salesPaise), 1);
  return (
    <figure>
      <div className="flex h-36 items-end gap-2" role="img" aria-label={`Sales for the last seven days: ${days.map((d) => `${shortWeekday(d.day)} ${formatINR(d.salesPaise)}`).join(', ')}`}>
        {days.map((d, i) => {
          const today = i === days.length - 1;
          const h = d.salesPaise ? Math.max(6, Math.round((d.salesPaise / max) * 100)) : 2;
          return (
            <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className={`num text-[0.68rem] ${today ? 'font-medium text-ink' : 'text-ink-3'}`}>{d.salesPaise ? formatINR(d.salesPaise).replace('₹', '') : ''}</span>
              <div className={`w-full max-w-10 rounded-t-lg ${today ? 'bg-emerald' : 'bg-emerald/25'}`} style={{ height: `${h}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 border-t border-line pt-2">
        {days.map((d, i) => (
          <span key={d.day} className={`flex-1 text-center text-xs ${i === days.length - 1 ? 'font-medium text-ink' : 'text-ink-3'}`}>
            {i === days.length - 1 ? 'Today' : shortWeekday(d.day)}
          </span>
        ))}
      </div>
    </figure>
  );
}
