import { useState } from 'react';
import { ArrowDownLeft, ArrowRightLeft, BookOpen, ChevronDown, Pencil, ReceiptText, RotateCcw, Undo2 } from 'lucide-react';
import { productName } from '../domain/catalog';
import { billParts } from '../domain/ledger';
import type { Activity } from '../domain/reports';
import { moveBill, openReceipt, reverseTransaction, startEditBill, useStore } from '../state/store';
import { digitalMethodLabel, formatMoney, formatQty, UNIT_LABEL } from '../utils/money';
import { Amount } from './ui';

const ICON = { bill: ReceiptText, payment: ArrowDownLeft, opening: BookOpen, reversal: Undo2, refund: Undo2 };

/** Single ledger/activity row shared by Home (compact) and Transactions (expandable + actions). */
export function ActivityRow({ activity: a, subtitle, compact = false }: { activity: Activity; subtitle: string; compact?: boolean }) {
  const data = useStore((s) => s.data);
  const currency = data.settings.currency ?? 'INR';
  const digitalLabel = digitalMethodLabel(currency);
  const fmt = (paise: number) => formatMoney(paise, currency);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [moving, setMoving] = useState(false);
  const Icon = ICON[a.kind];
  const bill = a.billId ? data.bills.find((b) => b.id === a.billId) : undefined;
  const canReverse = !compact && !a.voided && (a.kind === 'bill' || a.kind === 'payment');
  const color = a.kind === 'payment' ? 'text-emerald' : a.kind === 'reversal' ? 'text-ink-3' : a.method === 'credit' || a.kind === 'opening' ? 'text-amber' : 'text-ink';
  return (
    <li className="py-3" data-testid="activity">
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${a.kind === 'payment' ? 'bg-emerald-tint text-emerald' : 'bg-sand text-ink-2'}`} aria-hidden>
          <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 block break-words text-ink ${a.voided ? 'line-through decoration-ink-3' : ''}`}>{a.title}</span>
          <span className="num block text-sm text-ink-3">
            {subtitle}
            {a.voided && ' · reversed'}
          </span>
        </span>
        <Amount paise={a.amountPaise} className={`text-[1.05rem] ${a.voided ? 'text-ink-3 line-through' : color}`} />
        {!compact && bill && (
          <button type="button" className="icon-btn h-10 w-10" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} items of ${a.title}`} onClick={() => setOpen(!open)}>
            <ChevronDown size={18} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {open && bill && (
        <div className="anim-fade mt-3 ml-13 rounded-2xl bg-ivory p-4 text-sm">
          <ul className="space-y-1">
            {bill.items.map((i) => {
              const p = data.products.find((x) => x.id === i.productId);
              return (
                <li key={i.id} className="flex justify-between gap-3">
                  <span>
                    {p ? productName(p, data.settings.lang) : i.name} <span className="num text-ink-3">· {formatQty(i.qtyMilli)} {UNIT_LABEL[i.unit]} × {fmt(i.ratePaise)}</span>
                  </span>
                  <span className="num">{fmt(i.totalPaise)}</span>
                </li>
              );
            })}
          </ul>
          {bill.split && (
            <p className="num mt-2 border-t border-line pt-2 text-ink-2" data-testid="tx-split">
              Paid: {[bill.split.cashPaise ? `Cash ${fmt(bill.split.cashPaise)}` : '', bill.split.upiPaise ? `${digitalLabel} ${fmt(bill.split.upiPaise)}` : '', bill.split.creditPaise ? `Udhaar ${fmt(bill.split.creditPaise)}` : ''].filter(Boolean).join(' + ')}
            </p>
          )}
          {bill.voidReason && <p className="mt-2 text-ink-3">Reversed: {bill.voidReason}</p>}
          {bill.correctionOf && <p className="mt-2 text-ink-3">Replaces bill #{data.bills.find((b) => b.id === bill.correctionOf)?.number ?? ''}</p>}
          {bill.discountPaise > 0 && (
            <p className="mt-2 flex justify-between border-t border-line pt-2 text-ink-2">
              <span>Discount</span>
              <span className="num">−{fmt(bill.discountPaise)}</span>
            </p>
          )}
          {bill.taxPaise != null && bill.taxPaise > 0 && (
            <p className="mt-1 flex justify-between text-ink-2">
              <span>Tax (GST)</span>
              <span className="num">+{fmt(bill.taxPaise)}</span>
            </p>
          )}
        </div>
      )}
      {((canReverse && (open || !bill)) || (open && bill)) && (
        <div className="mt-2 ml-13 flex flex-wrap items-center gap-2">
          {bill && (
            <button type="button" className="btn btn-quiet min-h-10 px-3 text-sm" onClick={() => openReceipt(bill.id)} data-testid="tx-receipt">
              <ReceiptText size={15} aria-hidden /> Receipt
            </button>
          )}
          {canReverse && bill && (
            <button type="button" className="btn btn-quiet min-h-10 px-3 text-sm" onClick={() => startEditBill(bill.id)} data-testid="tx-edit">
              <Pencil size={15} aria-hidden /> Edit bill
            </button>
          )}
          {canReverse && (
            <>
              <select className="field h-10 min-h-0 w-auto py-0 text-sm" aria-label="Reason for reversing" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">Reason…</option>
                <option value="entered by mistake">Entered by mistake</option>
                <option value="customer returned goods">Customer returned goods</option>
                <option value="wrong amount">Wrong amount</option>
                <option value="wrong customer">Wrong customer</option>
              </select>
              <button type="button" className="btn btn-quiet min-h-10 px-3 text-sm" onClick={() => reverseTransaction(a.kind === 'bill' ? 'bill' : 'payment', a.billId ?? a.paymentId!, reason || undefined)}>
                <RotateCcw size={15} aria-hidden /> Reverse
              </button>
            </>
          )}
          {canReverse && bill && billParts(bill).creditPaise > 0 && (
            <button type="button" className="btn btn-quiet min-h-10 px-3 text-sm" onClick={() => setMoving(!moving)} data-testid="tx-move">
              <ArrowRightLeft size={15} aria-hidden /> Wrong customer
            </button>
          )}
        </div>
      )}
      {moving && bill && (
        <div className="mt-2 ml-13 flex flex-wrap gap-2 rounded-2xl bg-ivory p-3 text-sm">
          <span className="w-full text-ink-2">Move the udhaar to (the old bill stays, marked reversed):</span>
          {data.customers.filter((c) => c.id !== bill.customerId).map((c) => (
            <button key={c.id} type="button" className="btn btn-outline min-h-10 px-3 text-sm" onClick={() => moveBill(bill.id, c.id) && setMoving(false)}>
              {c.name}{c.note ? ` · ${c.note}` : ''}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
