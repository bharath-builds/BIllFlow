import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useStore } from '../state/store';
import type { Bill } from '../types';
import { digitalMethodLabel, formatMoney } from '../utils/money';

interface SavedSummary {
  id: string;
  line: string;
}

function describeSavedBill(
  bill: Bill,
  customerName: string | undefined,
  currency: Parameters<typeof formatMoney>[1],
): string {
  const fmt = (paise: number) => formatMoney(paise, currency);
  const digital = digitalMethodLabel(currency);
  const amount = fmt(bill.totalPaise);

  let typeText: string;
  if (bill.split) {
    const parts: string[] = [];
    if (bill.split.cashPaise > 0) parts.push(`${fmt(bill.split.cashPaise)} Cash`);
    if (bill.split.upiPaise > 0) parts.push(`${fmt(bill.split.upiPaise)} ${digital}`);
    if (bill.split.creditPaise > 0) parts.push(`${fmt(bill.split.creditPaise)} Udhaar`);
    typeText = parts.length ? `(${parts.join(' + ')})` : 'Split';
  } else if (bill.method === 'credit') {
    typeText = 'Udhaar';
  } else if (bill.method === 'upi') {
    typeText = digital;
  } else {
    typeText = 'Cash';
  }

  return customerName ? `${customerName} - ${amount} ${typeText}` : `${amount} ${typeText}`;
}

/**
 * Brief 2-second confirmation overlay shown right after a bill is saved,
 * without blocking pointer events for fast counter work.
 */
export function BillSavedOverlay() {
  const scope = useStore((s) => s.scope);
  const bills = useStore((s) => s.data.bills);
  const customers = useStore((s) => s.data.customers);
  const currency = useStore((s) => s.data.settings.currency ?? 'INR');
  const [saved, setSaved] = useState<SavedSummary | null>(null);

  const prevScopeRef = useRef<string | null>(null);
  const seenIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const currentIds = new Set(bills.map((b) => b.id));

    // Skip overlay on initial mount or when switching/resetting shop datasets.
    if (seenIdsRef.current === null || prevScopeRef.current !== scope || bills.length < seenIdsRef.current.size) {
      prevScopeRef.current = scope;
      seenIdsRef.current = currentIds;
      return;
    }

    const added = bills.filter((b) => !seenIdsRef.current!.has(b.id));
    seenIdsRef.current = currentIds;

    if (added.length !== 1) return;
    const latest = added[0];
    if (latest.voidedAt) return;

    const customerName = latest.customerId ? customers.find((c) => c.id === latest.customerId)?.name : undefined;
    setSaved({
      id: latest.id,
      line: describeSavedBill(latest, customerName, currency),
    });
  }, [bills, customers, currency, scope]);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(null), 2000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  if (!saved) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-5 backdrop-blur-[1px]"
      role="status"
      aria-live="polite"
      data-testid="bill-saved-overlay"
    >
      <div
        onClick={() => setSaved(null)}
        className="pointer-events-auto anim-rise flex w-full max-w-sm flex-col items-center rounded-[1.5rem] border border-line bg-paper px-6 py-8 text-center shadow-soft"
      >
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald text-white" aria-hidden>
          <Check size={34} strokeWidth={2.75} />
        </span>
        <p className="mt-4 font-serif text-[1.85rem] leading-tight text-ink">Bill save ho gaya</p>
        <p className="num mt-2 text-[1.05rem] font-medium text-ink-2" data-testid="bill-saved-detail">
          {saved.line}
        </p>
      </div>
    </div>
  );
}
