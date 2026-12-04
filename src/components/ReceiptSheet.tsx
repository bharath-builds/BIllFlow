import { MessageCircle, Printer } from 'lucide-react';
import { receiptText } from '../domain/receipt';
import { closeReceipt, useStore } from '../state/store';
import { Sheet } from './ui';

/** The receipt of a saved bill: print it, or open WhatsApp with the text to send it yourself. */
export function ReceiptSheet() {
  const billId = useStore((s) => s.receiptOpen);
  const data = useStore((s) => s.data);
  const text = billId ? receiptText(data, billId) : null;
  return (
    <Sheet
      open={Boolean(text)}
      onClose={closeReceipt}
      eyebrow="Receipt"
      title={text?.split('\n').find((l) => l.startsWith('Bill #'))?.split(' · ')[0] ?? 'Receipt'}
      testId="receipt-sheet"
      footer={
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn btn-outline" onClick={() => window.print()}>
            <Printer size={18} aria-hidden /> Print
          </button>
          <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(text ?? '')}`} target="_blank" rel="noreferrer" data-testid="receipt-whatsapp">
            <MessageCircle size={18} aria-hidden /> WhatsApp
          </a>
        </div>
      }
    >
      <pre className="receipt-print num whitespace-pre-wrap rounded-xl border border-line bg-paper p-4 font-sans text-[0.95rem] leading-relaxed text-ink" data-testid="receipt-text">
        {text}
      </pre>
      <p className="mt-2 text-xs text-ink-3">WhatsApp opens with this text; you choose who to send it to.</p>
    </Sheet>
  );
}
