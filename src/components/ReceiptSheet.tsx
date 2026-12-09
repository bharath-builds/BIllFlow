import { useState } from 'react';
import { MessageCircle, Printer } from 'lucide-react';
import { productName } from '../domain/catalog';
import { receiptText } from '../domain/receipt';
import { closeReceipt, useStore } from '../state/store';
import { digitalMethodLabel, formatMoney, formatQty, getCurrencyMeta, UNIT_LABEL } from '../utils/money';
import { Sheet } from './ui';

/** The receipt / invoice of a saved bill: thermal 80mm or A4 invoice print, or WhatsApp share. */
export function ReceiptSheet() {
  const billId = useStore((s) => s.receiptOpen);
  const data = useStore((s) => s.data);
  const [format, setFormat] = useState<'thermal' | 'a4'>('thermal');
  const bill = billId ? data.bills.find((b) => b.id === billId) : undefined;
  const text = billId ? receiptText(data, billId) : null;
  const currency = data.settings.currency ?? 'INR';
  const meta = getCurrencyMeta(currency);
  const digital = digitalMethodLabel(currency);
  const fmt = (p: number) => formatMoney(p, currency);
  const customer = bill?.customerId ? data.customers.find((c) => c.id === bill.customerId) : undefined;

  return (
    <Sheet
      open={Boolean(text && bill)}
      onClose={closeReceipt}
      eyebrow="Receipt &amp; invoice"
      title={bill ? `Bill #${bill.number}` : 'Receipt'}
      testId="receipt-sheet"
      footer={
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn btn-outline" onClick={() => window.print()}>
            <Printer size={18} aria-hidden /> Print {format === 'a4' ? 'A4' : '80mm'}
          </button>
          <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(text ?? '')}`} target="_blank" rel="noreferrer" data-testid="receipt-whatsapp">
            <MessageCircle size={18} aria-hidden /> WhatsApp
          </a>
        </div>
      }
    >
      <div className="mb-3 flex gap-2" role="group" aria-label="Receipt layout">
        <button type="button" className="chip min-h-9 px-3.5 text-xs" aria-pressed={format === 'thermal'} onClick={() => setFormat('thermal')}>
          Thermal 80mm
        </button>
        <button type="button" className="chip min-h-9 px-3.5 text-xs" aria-pressed={format === 'a4'} onClick={() => setFormat('a4')}>
          Invoice view
        </button>
      </div>

      {format === 'thermal' ? (
        <pre className="receipt-print num whitespace-pre-wrap rounded-xl border border-line bg-paper p-4 font-sans text-[0.95rem] leading-relaxed text-ink" data-testid="receipt-text">
          {text}
        </pre>
      ) : (
        bill && (
          <div className="receipt-print receipt-print-a4 rounded-xl border border-line bg-paper p-5 text-sm text-ink" data-testid="receipt-text">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
              <div>
                <p className="font-serif text-xl text-ink">{data.settings.shopName}</p>
                {data.settings.address && <p className="text-xs text-ink-3">{data.settings.address}</p>}
                {data.settings.contactPhone && <p className="num text-xs text-ink-3">Ph: {data.settings.contactPhone}</p>}
              </div>
              <div className="text-right">
                <p className="eyebrow">Invoice</p>
                <p className="num font-semibold text-ink">#{bill.number}</p>
                <p className="num text-xs text-ink-3">
                  {new Date(bill.createdAt).toLocaleString(meta.locale, { dateStyle: 'medium', timeStyle: 'short' })}
                </p>
              </div>
            </div>
            {customer && (
              <div className="mt-3 border-b border-line pb-2.5 text-xs text-ink-2">
                <span className="text-ink-3">Customer: </span>
                <span className="font-medium text-ink">{customer.name}</span>
                {customer.phone && <span className="num text-ink-3"> · {customer.phone}</span>}
              </div>
            )}
            <table className="mt-3 w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-ink-3">
                  <th className="py-1.5 font-medium">Item</th>
                  <th className="py-1.5 text-right font-medium">Qty</th>
                  <th className="py-1.5 text-right font-medium">Rate</th>
                  <th className="py-1.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {bill.items.map((i) => {
                  const p = i.productId ? data.products.find((x) => x.id === i.productId) : undefined;
                  return (
                    <tr key={i.id}>
                      <td className="py-2 pr-2 font-medium text-ink">{p ? productName(p, data.settings.lang) : i.name}</td>
                      <td className="num py-2 text-right text-ink-2">{formatQty(i.qtyMilli)} {UNIT_LABEL[i.unit]}</td>
                      <td className="num py-2 text-right text-ink-2">{fmt(i.ratePaise)}</td>
                      <td className="num py-2 text-right font-medium text-ink">{fmt(i.totalPaise)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-3 space-y-1 border-t border-line pt-2.5 text-xs">
              <div className="flex justify-between text-ink-2">
                <span>Subtotal</span>
                <span className="num">{fmt(bill.subtotalPaise)}</span>
              </div>
              {bill.discountPaise > 0 && (
                <div className="flex justify-between text-emerald">
                  <span>Discount</span>
                  <span className="num">−{fmt(bill.discountPaise)}</span>
                </div>
              )}
              {bill.taxPaise != null && bill.taxPaise > 0 && (
                <div className="flex justify-between text-ink-2">
                  <span>Tax (GST)</span>
                  <span className="num">+{fmt(bill.taxPaise)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-line pt-1.5 text-base font-semibold text-ink">
                <span>Total</span>
                <span className="num">{fmt(bill.totalPaise)}</span>
              </div>
              <p className="pt-1 text-ink-3">
                {bill.split
                  ? [
                      bill.split.cashPaise ? `Cash ${fmt(bill.split.cashPaise)}` : '',
                      bill.split.upiPaise ? `${digital} ${fmt(bill.split.upiPaise)}` : '',
                      bill.split.creditPaise ? `Udhaar ${fmt(bill.split.creditPaise)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' + ')
                  : bill.method === 'upi'
                    ? `Paid by ${digital}`
                    : bill.method === 'cash'
                      ? 'Paid in cash'
                      : 'On udhaar account'}
                {bill.voidedAt ? ' · REVERSED' : ''}
              </p>
            </div>
          </div>
        )
      )}
      <p className="mt-2 text-xs text-ink-3">WhatsApp opens with the receipt text; you choose who to send it to.</p>
    </Sheet>
  );
}
