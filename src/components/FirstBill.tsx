import { Check, ReceiptText } from 'lucide-react';
import { activeProducts, productName } from '../domain/catalog';
import { openReceipt, useStore } from '../state/store';
import { submitTyped } from '../state/voiceController';
import { getPack } from '../voice/languages';
import { formatQty } from '../utils/money';

/**
 * Guided first real bill, for a new shop with products and no bills yet:
 * add an item (by voice, typing or tapping), check it, take payment (cash,
 * UPI or udhaar), see the receipt. Each step ticks when it really happened.
 * Uses the shop's own products — never sample data.
 */
export function FirstBill() {
  const data = useStore((s) => s.data);
  const lastReceipt = useStore((s) => s.lastReceipt);
  const live = activeProducts(data.products);
  const first = live.find((p) => p.ratePaise !== null) ?? live[0];
  const firstBill = data.bills.length === 1 ? data.bills[0] : undefined;
  if (!first || data.bills.length > 1 || (data.bills.length === 1 && lastReceipt !== firstBill?.id)) return null;
  const pack = getPack(data.settings.lang);
  const example = `${productName(first, data.settings.lang)} 1 ${pack.unitNames[first.unit]}`;
  const steps = [
    { done: data.draft.items.length > 0 || Boolean(firstBill), label: 'Add an item', hint: `Tap the microphone and say “${example}”, or type it.` },
    { done: Boolean(firstBill), label: 'Check the bill', hint: 'Quantities and prices come from your product list; tap a line to change it.' },
    { done: Boolean(firstBill), label: 'Take payment', hint: 'Cash, UPI, or Udhaar for a customer. Nothing is saved until you choose.' },
    { done: Boolean(firstBill), label: 'Receipt', hint: 'Print it or send it on WhatsApp.' },
  ];
  const stock = first.trackStock ? data.movements.filter((m) => m.productId === first.id).reduce((s, m) => s + m.qtyMilli, 0) : null;
  return (
    <section aria-labelledby="first-bill-title" className="card mt-6 p-5 md:p-6" data-testid="first-bill">
      <p className="eyebrow">Your first bill</p>
      <h2 id="first-bill-title" className="mt-1 text-[1.5rem] text-ink">
        {firstBill ? 'Done — your first bill is saved.' : 'Make your first real bill'}
      </h2>
      <ol className="mt-3 space-y-3">
        {steps.map((s, i) => (
          <li key={s.label} className="flex gap-3">
            <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${s.done ? 'bg-emerald text-white' : 'bg-sand text-ink-2'}`} aria-hidden>
              {s.done ? <Check size={14} /> : i + 1}
            </span>
            <span>
              <span className={`block font-medium ${s.done ? 'text-ink-3 line-through' : 'text-ink'}`}>{s.label}</span>
              {!s.done && <span className="block text-sm text-ink-3">{s.hint}</span>}
            </span>
          </li>
        ))}
      </ol>
      {firstBill ? (
        <button type="button" className="btn btn-primary mt-4 w-full sm:w-auto" onClick={() => openReceipt(firstBill.id)} data-testid="first-bill-receipt">
          <ReceiptText size={18} aria-hidden /> See the receipt
        </button>
      ) : (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {!data.draft.items.length && (
            <button type="button" className="btn btn-outline" onClick={() => submitTyped(example)} data-testid="first-bill-try">
              Add “{example}”
            </button>
          )}
          {data.draft.items.length > 0 && (
            <a href="#/billing" className="btn btn-primary">
              Go to the bill and take payment
            </a>
          )}
        </div>
      )}
      {stock !== null && !firstBill && (
        <p className="mt-3 text-xs text-ink-3">
          In stock: {formatQty(stock)} {pack.unitNames[first.unit]}. Saving the bill takes it out of stock; reversing the bill puts it back.
        </p>
      )}
    </section>
  );
}
