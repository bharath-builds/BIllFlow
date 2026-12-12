import { useState, type FormEvent } from 'react';
import { AlertTriangle, Check, UserPlus } from 'lucide-react';
import { totalsOf } from '../domain/billing';
import { productName } from '../domain/catalog';
import { advanceOf, balanceOf } from '../domain/ledger';
import { answerCustomerName, answerQty, answerRate, cancelPending, choosePriceKind, chooseOption, confirmPending, saveAsUpi, useStore } from '../state/store';
import { respond } from '../state/voiceController';
import type { CommandResult } from '../types';
import { currencySymbol, digitalMethodLabel, formatMoney, formatQty, parseRupeeInput, spokenAmount, UNIT_LABEL } from '../utils/money';
import { getPack } from '../voice/languages';
import { Row } from './ui';

const STICKY_BAR = 'sticky bottom-0 z-10 -mx-5 -mb-5 mt-4 grid grid-cols-2 gap-3 rounded-b-[1.25rem] bg-inherit px-5 pt-3 pb-5';
const act = (fn: () => CommandResult) => void respond(fn());
const p_balance = (data: { ledger: Parameters<typeof balanceOf>[0] }, id: string | null) => (id ? balanceOf(data.ledger, id) : 0);

/**
 * Renders whatever the conversation is waiting on — a confirmation before
 * money moves, or a targeted follow-up question — as tappable controls.
 * Voice replies ("haan", "nahi", "90 rupaye kilo") resolve the same state.
 */
export function PendingPanel() {
  const pending = useStore((s) => s.ctx.pending);
  const data = useStore((s) => s.data);
  const [rate, setRate] = useState('');
  const [count, setCount] = useState('');
  const [customerName, setCustomerName] = useState('');
  if (!pending) return null;
  const lang = data.settings.lang;
  const currency = data.settings.currency ?? 'INR';
  const symbol = currencySymbol(currency);
  const digitalLabel = digitalMethodLabel(currency);
  const fmt = (paise: number) => formatMoney(paise, currency);
  const nameOfCustomer = (id: string) => data.customers.find((c) => c.id === id)?.name ?? '';
  const nameOfProduct = (id: string) => {
    const p = data.products.find((x) => x.id === id);
    return p ? productName(p, lang) : '';
  };

  const confirmBar = (confirmLabel: string, tone: 'primary' | 'amber' = 'primary') => (
    // Pinned to the bottom of the sheet while the panel is on screen, so the decision never scrolls away.
    <div className={STICKY_BAR}>
      <button type="button" className="btn btn-outline" onClick={() => act(cancelPending)}>
        Cancel
      </button>
      <button type="button" className={`btn ${tone === 'amber' ? 'btn-amber' : 'btn-primary'}`} onClick={() => act(confirmPending)} data-testid="confirm-pending">
        <Check size={18} aria-hidden /> {confirmLabel}
      </button>
    </div>
  );

  const frame = (title: string, body: React.ReactNode, warn = false) => (
    <section aria-label={title} className={`anim-rise mt-4 rounded-[1.25rem] border p-5 ${warn ? 'border-amber/40 bg-amber-tint' : 'border-line bg-emerald-wash'}`} data-testid="pending-panel">
      <p className="eyebrow mb-2">{title}</p>
      {body}
    </section>
  );

  const renderDraftSummary = () => {
    if (!data.draft.items.length) return null;
    const totals = totalsOf(data.draft, Boolean(data.settings.taxEnabled));
    return (
      <div className="mt-2.5 rounded-2xl border border-line bg-paper p-3.5" data-testid="confirm-draft-summary">
        <ul className="space-y-1.5 text-[0.88rem]" data-testid="confirm-items">
          {data.draft.items.map((item) => {
            const label = item.productId ? nameOfProduct(item.productId) || item.name : item.name;
            const qty = `${formatQty(item.qtyMilli)}${UNIT_LABEL[item.unit]}`;
            return (
              <li key={item.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-ink-2">
                  <span className="font-medium text-ink">{label}</span>{' '}
                  <span className="num text-ink-3">
                    {qty} × {fmt(item.ratePaise)}
                  </span>
                </span>
                <span className="num shrink-0 font-medium text-ink">{fmt(item.totalPaise)}</span>
              </li>
            );
          })}
        </ul>
        <div className="num mt-2.5 space-y-1 border-t border-line pt-2 text-[0.86rem]">
          <div className="flex justify-between text-ink-3">
            <span>Subtotal</span>
            <span>{fmt(totals.subtotalPaise)}</span>
          </div>
          {totals.discountPaise > 0 && (
            <div className="flex justify-between text-ink-3">
              <span>Discount</span>
              <span>−{fmt(totals.discountPaise)}</span>
            </div>
          )}
          {(totals.taxPaise ?? 0) > 0 && (
            <div className="flex justify-between text-ink-3">
              <span>Tax</span>
              <span>+{fmt(totals.taxPaise ?? 0)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-dashed border-line pt-1 font-semibold text-ink">
            <span>Payable</span>
            <span>{fmt(totals.totalPaise)}</span>
          </div>
        </div>
      </div>
    );
  };

  switch (pending.kind) {
    case 'confirm_credit': {
      const prev = balanceOf(data.ledger, pending.customerId);
      return frame(
        'Confirm udhaar',
        <>
          <p className="font-serif text-2xl text-ink">{nameOfCustomer(pending.customerId)}</p>
          {renderDraftSummary()}
          <div className="mt-2 divide-y divide-line">
            <Row label="Previous balance" value={fmt(prev)} testId="credit-prev" />
            <Row label="Current bill" value={fmt(pending.totalPaise)} testId="credit-bill" />
            <Row label="New balance" value={fmt(prev + pending.totalPaise)} strong testId="credit-next" />
          </div>
          {confirmBar('Confirm', 'amber')}
        </>,
      );
    }
    case 'confirm_split': {
      const prev = p_balance(data, pending.customerId);
      const due = pending.totalPaise - pending.paidPaise;
      return frame(
        'Confirm split payment',
        <>
          <p className="font-serif text-2xl text-ink">{pending.customerId ? nameOfCustomer(pending.customerId) : ''}</p>
          {renderDraftSummary()}
          <p className="num mt-2 rounded-2xl bg-paper p-3 text-center text-lg text-ink" data-testid="split-confirm-equation">
            {fmt(pending.totalPaise)} = {fmt(pending.paidPaise)} {pending.paidMethod === 'upi' ? digitalLabel : 'cash'} + {fmt(due)} udhaar
          </p>
          <div className="mt-2 divide-y divide-line">
            <Row label="Previous balance" value={fmt(prev)} />
            <Row label="Added to udhaar" value={fmt(due)} testId="split-due" />
            <Row label="New balance" value={fmt(prev + due)} strong testId="split-next" />
          </div>
          {confirmBar('Save bill', 'amber')}
        </>,
      );
    }
    case 'choose_customer':
      return frame(
        'Which customer?',
        <>
          <p className="mb-3 text-sm text-ink-3">More than one customer has this name. Tap one, or say the surname, area or “pehla / doosra”.</p>
          <div className="grid grid-cols-1 gap-3">
            {pending.options.map((id, i) => {
              const c = data.customers.find((x) => x.id === id);
              if (!c) return null;
              return (
                <button key={id} type="button" className="btn btn-outline justify-between" onClick={() => act(() => chooseOption(i))} data-testid="choose-customer">
                  <span>
                    {c.name}
                    {c.note && <span className="text-ink-3"> · {c.note}</span>}
                    {c.phone && <span className="num text-ink-3"> · …{c.phone.slice(-4)}</span>}
                  </span>
                  <span className="num text-sm text-ink-3">owes {fmt(Math.max(0, balanceOf(data.ledger, id)))}</span>
                </button>
              );
            })}
          </div>
          <button type="button" className="btn btn-quiet mt-3 w-full" onClick={() => act(cancelPending)}>
            Cancel
          </button>
        </>,
      );
    case 'confirm_payment': {
      const prev = balanceOf(data.ledger, pending.customerId);
      const over = pending.requestedPaise > pending.amountPaise;
      return frame(
        over ? 'More than the balance' : pending.duplicate ? 'Possible duplicate' : 'Confirm payment',
        <>
          <p className="font-serif text-2xl text-ink">{nameOfCustomer(pending.customerId)}</p>
          {over && (
            <p className="mt-2 flex gap-2 text-sm text-amber">
              <AlertTriangle size={18} className="shrink-0" aria-hidden />
              Heard {fmt(pending.requestedPaise)}, but only {fmt(prev)} is pending. Recording the full balance instead — return the extra {fmt(pending.requestedPaise - prev)}.
            </p>
          )}
          {pending.duplicate && (
            <p className="mt-2 flex gap-2 text-sm text-amber">
              <AlertTriangle size={18} className="shrink-0" aria-hidden />
              The same amount was recorded for this customer in the last two minutes.
            </p>
          )}
          <div className="mt-2 divide-y divide-line">
            <Row label="Previous balance" value={fmt(prev)} />
            <Row label={`Payment received (${pending.method === 'upi' ? digitalLabel : 'cash'})`} value={fmt(pending.amountPaise)} testId="payment-amount" />
            <Row label="Remaining balance" value={fmt(prev - pending.amountPaise)} strong testId="payment-next" />
          </div>
          {confirmBar('Record payment', over || pending.duplicate ? 'amber' : 'primary')}
        </>,
        over || pending.duplicate,
      );
    }
    case 'create_customer':
      return frame(
        'New customer',
        <>
          <p className="flex items-center gap-2 font-serif text-2xl text-ink">
            <UserPlus size={22} className="text-emerald" aria-hidden /> {pending.name}
          </p>
          <p className="mt-1 text-sm text-ink-3">No customer with this name yet. Create one?</p>
          {confirmBar('Create customer')}
        </>,
      );
    case 'confirm_uncertain': {
      const items = data.draft.items.filter((i) => pending.itemIds.includes(i.id));
      return frame(
        'Please check',
        <>
          <p className="text-ink-2">{pending.large ? 'This line is much larger than usual. Is it right?' : 'These were hard to hear. Are they right?'}</p>
          <ul className="mt-2 divide-y divide-line">
            {items.map((i) => (
              <li key={i.id} className="flex justify-between py-2">
                <span>{i.productId ? nameOfProduct(i.productId) : i.name}</span>
                <span className="num">{fmt(i.totalPaise)}</span>
              </li>
            ))}
          </ul>
          <div className={STICKY_BAR}>
            <button type="button" className="btn btn-outline" onClick={() => act(cancelPending)}>
              Remove
            </button>
            <button type="button" className="btn btn-primary" onClick={() => act(confirmPending)} data-testid="confirm-pending">
              <Check size={18} aria-hidden /> Correct
            </button>
          </div>
        </>,
        true,
      );
    }
    case 'confirm_save':
      return frame(
        'How was it paid?',
        <>
          {renderDraftSummary()}
          <p className="num mt-2 font-serif text-3xl text-ink" data-testid="finish-total">{fmt(pending.totalPaise)}</p>
          <p className="mt-1 text-sm text-ink-3">Nothing is saved until you choose. For udhaar, say the customer’s name.</p>
          <div className={STICKY_BAR.replace('grid-cols-2', 'grid-cols-3')}>
            <button type="button" className="btn btn-outline" onClick={() => act(cancelPending)}>
              Not yet
            </button>
            <button type="button" className="btn btn-outline" onClick={() => act(saveAsUpi)} data-testid="finish-upi">
              {digitalLabel}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => act(confirmPending)} data-testid="confirm-pending">
              <Check size={18} aria-hidden /> Cash
            </button>
          </div>
        </>,
      );
    case 'confirm_rate': {
      const product = data.products.find((x) => x.id === pending.productId);
      return frame(
        'Change the saved rate?',
        <>
          <p className="font-serif text-2xl text-ink">{nameOfProduct(pending.productId)}</p>
          <div className="mt-2 divide-y divide-line">
            <Row label="Now" value={product?.ratePaise ? fmt(product.ratePaise) : '—'} />
            <Row label={`New (per ${product ? UNIT_LABEL[product.unit] : 'unit'})`} value={fmt(pending.ratePaise)} testId="rate-new" strong />
          </div>
          <p className="mt-1 text-sm text-ink-3">Past bills keep the price they were sold at.</p>
          {confirmBar('Change rate')}
        </>,
      );
    }
    case 'confirm_refund': {
      const adv = advanceOf(data.ledger, pending.customerId);
      return frame(
        'Give back advance',
        <>
          <p className="font-serif text-2xl text-ink">{nameOfCustomer(pending.customerId)}</p>
          <div className="mt-2 divide-y divide-line">
            <Row label="Advance held" value={fmt(adv)} />
            <Row label={`Given back (${pending.method === 'upi' ? digitalLabel : 'cash'})`} value={fmt(pending.amountPaise)} testId="refund-amount-confirm" />
            <Row label="Advance left" value={fmt(adv - pending.amountPaise)} strong />
          </div>
          {confirmBar('Record refund', 'amber')}
        </>,
        true,
      );
    }
    case 'need_qty': {
      const submit = (e: FormEvent) => {
        e.preventDefault();
        const n = Number(count);
        if (!Number.isInteger(n) || n <= 0) return;
        setCount('');
        act(() => answerQty(n));
      };
      const unit = getPack(lang).unitNames[pending.item.unit];
      return frame(
        'How many?',
        <form onSubmit={submit}>
          <label htmlFor="pending-qty" className="text-ink-2">
            How many {unit} of <strong className="font-medium text-ink">{pending.item.productId ? nameOfProduct(pending.item.productId) : pending.item.name}</strong> for {fmt(pending.amountPaise)}?
          </label>
          <div className="mt-2 flex gap-2">
            <input id="pending-qty" inputMode="numeric" className="field num" placeholder="e.g. 2" value={count} onChange={(e) => setCount(e.target.value)} />
            <button className="btn btn-primary" type="submit">
              Add
            </button>
          </div>
        </form>,
      );
    }
    case 'confirm_customer':
      return frame(
        'Do you mean…?',
        <>
          <p className="font-serif text-2xl text-ink">{nameOfCustomer(pending.customerId)}</p>
          <p className="mt-1 text-sm text-ink-3">
            Heard “{pending.heard}”. Say “haan, yaad rakho” to remember this nickname for {nameOfCustomer(pending.customerId)}.
          </p>
          {confirmBar('Yes, this customer')}
        </>,
      );
    case 'confirm_learn':
      return frame(
        'Remember this?',
        <>
          <ul className="divide-y divide-line">
            {pending.learn.map((l) => (
              <li key={`${l.kind}:${l.targetId}`} className="py-2 text-ink">
                {nameOfProduct(l.targetId)} → {l.kind === 'preferred_unit' ? getPack(lang).unitNames[l.unit] : `“${l.phrase}”`}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-ink-3">Used when you say the product without a unit. You can change it in Settings.</p>
          {confirmBar('Remember')}
        </>,
      );
    case 'create_product': {
      const d = pending.draft;
      const unitName = d.unit ? getPack(lang).unitNames[d.unit] : '—';
      const ask = { name: 'What is the product called?', price: 'What is the selling price?', unit: 'Sold by kg, litre, piece or packet?', confirm: 'Check and save' }[pending.awaiting];
      return frame(
        'New product',
        <>
          <div className="divide-y divide-line" data-testid="new-product">
            <Row label="Name" value={d.name || '—'} />
            <Row label="Selling price" value={d.sellPaise !== null ? `${fmt(d.sellPaise)} / ${unitName}` : '—'} />
            <Row label="Cost price" value={d.costPaise !== null ? fmt(d.costPaise) : 'Not given'} />
            <Row label="Opening stock" value={d.stockMilli !== null ? `${d.stockMilli / 1000} ${unitName}` : 'Not tracked'} />
          </div>
          <p className="mt-2 text-sm text-ink-3">{ask}{pending.awaiting !== 'confirm' && ' Say it or type it.'}</p>
          {pending.awaiting === 'confirm' ? (
            confirmBar('Save product')
          ) : (
            <button type="button" className="btn btn-outline mt-4 w-full" onClick={() => act(cancelPending)}>
              Cancel
            </button>
          )}
        </>,
      );
    }
    case 'confirm_reverse': {
      const label =
        pending.target.type === 'bill'
          ? `Bill #${data.bills.find((b) => b.id === pending.target.id)?.number ?? ''}`
          : `Payment from ${nameOfCustomer(data.payments.find((p) => p.id === pending.target.id)?.customerId ?? '')}`;
      return frame(
        'Reverse transaction',
        <>
          <p className="font-serif text-2xl text-ink">{label}</p>
          <p className="mt-1 text-sm text-ink-3">The original stays in your records. A reversal entry is added so balances and totals are corrected.</p>
          {confirmBar('Reverse', 'amber')}
        </>,
        true,
      );
    }
    case 'need_customer_name': {
      const submit = (e: FormEvent) => {
        e.preventDefault();
        const name = customerName.trim().replace(/\s+/g, ' ');
        if (!name) return;
        setCustomerName('');
        act(() => answerCustomerName(name));
      };
      return frame(
        'New customer',
        <form onSubmit={submit} data-testid="new-customer-name">
          <label htmlFor="pending-customer-name" className="text-ink-2">
            Customer's name
          </label>
          <div className="mt-2 flex gap-2">
            <input id="pending-customer-name" className="field" autoComplete="off" placeholder="e.g. Suresh" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            <button className="btn btn-primary" type="submit" data-testid="add-customer-name">
              <UserPlus size={18} aria-hidden /> Add
            </button>
          </div>
          <p className="mt-2 text-sm text-ink-3">Or say it, e.g. “Suresh” or “uska naam Suresh hai”.</p>
          <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => act(cancelPending)}>
            Cancel
          </button>
        </form>,
      );
    }
    case 'need_rate': {
      const submit = (e: FormEvent) => {
        e.preventDefault();
        const paise = parseRupeeInput(rate);
        if (paise === null || paise <= 0) return;
        setRate('');
        act(() => answerRate(paise));
      };
      const unit = getPack(lang).unitNames[pending.item.unit];
      return frame(
        'Rate needed',
        <form onSubmit={submit}>
          <label htmlFor="pending-rate" className="text-ink-2">
            Rate of <strong className="font-medium text-ink">{pending.item.productId ? nameOfProduct(pending.item.productId) : pending.item.name}</strong> per {unit}
          </label>
          <div className="mt-2 flex gap-2">
            <input id="pending-rate" inputMode="decimal" className="field num" placeholder={`${symbol} per unit`} value={rate} onChange={(e) => setRate(e.target.value)} />
            <button className="btn btn-primary" type="submit">
              Set
            </button>
          </div>
          <p className="mt-2 text-sm text-ink-3">Or say it, e.g. “90 rupaye kilo”.</p>
        </form>,
      );
    }
    case 'choose_product':
      return frame(
        'Which one?',
        <div className="grid grid-cols-2 gap-3">
          {pending.options.map((id, i) => (
            <button key={id} type="button" className="btn btn-outline" onClick={() => act(() => chooseOption(i))}>
              {nameOfProduct(id)}
            </button>
          ))}
        </div>,
      );
    case 'price_kind': {
      const price = pending.parsed.pricePaise ?? 0;
      const product = data.products.find((p) => p.id === pending.parsed.match.productId);
      const unit = getPack(lang).unitNames[product?.unit ?? 'kg'];
      return frame(
        'Rate or total?',
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" className="btn btn-outline" onClick={() => act(() => choosePriceKind('rate'))}>
            {symbol}{spokenAmount(price)} per {unit}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => act(() => choosePriceKind('total'))}>
            {symbol}{spokenAmount(price)} total
          </button>
        </div>,
      );
    }
  }
}
