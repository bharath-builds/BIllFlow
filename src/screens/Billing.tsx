import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, BookUser, Banknote, CheckCircle2, Minus, Plus, ReceiptText, Search, Smartphone, Split, Trash2, Undo2, X } from 'lucide-react';
import { MicButton } from '../components/MicButton';
import { SyncBadge } from '../components/SyncBadge';
import { Amount, EmptyState, PageHeader, Sheet } from '../components/ui';
import { totalsOf } from '../domain/billing';
import { productName, searchProducts } from '../domain/catalog';
import { allBalances } from '../domain/ledger';
import {
  addCustomer,
  addProductManual,
  clearDraft,
  openAssistant,
  openReceipt,
  removeDraftItem,
  requestCredit,
  requestSplit,
  saveCashBill,
  saveUpiBill,
  setDraftDiscount,
  setItemQty,
  setItemRate,
  undoDraft,
  useStore,
} from '../state/store';
import { respond } from '../state/voiceController';
import type { BillItem, PaidMethod, PaymentMethod, Product } from '../types';
import { billTitle } from '../domain/reports';
import { formatINR, formatQty, parseRupeeInput, UNIT_LABEL } from '../utils/money';

const STEP: Record<string, number> = { kg: 500, l: 500, g: 50_000, ml: 100_000, packet: 1000, piece: 1000, dozen: 1000 };

/** Commit-on-blur numeric input so typing "1." doesn't fight re-renders. */
function NumberCell({ value, onCommit, label, prefix, testId }: { value: string; onCommit: (v: string) => boolean | void; label: string; prefix?: string; testId?: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const commit = () => {
    if (draft === value) return;
    if (onCommit(draft) === false) setDraft(value);
  };
  return (
    <span className="relative inline-flex">
      {prefix && <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3">{prefix}</span>}
      <input
        aria-label={label}
        data-testid={testId}
        inputMode="decimal"
        className={`num h-12 w-full rounded-xl border border-line bg-paper text-right text-[1.02rem] focus:border-emerald focus:outline-none ${prefix ? 'pr-3 pl-7' : 'px-3'}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
    </span>
  );
}

function ItemRow({ item, name, flash }: { item: BillItem; name: string; flash: boolean }) {
  const step = STEP[item.unit] ?? 1000;
  const parseQty = (v: string) => {
    const n = Number(v.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return setItemQty(item.id, -1);
    return setItemQty(item.id, Math.round(n * 1000));
  };
  return (
    <li className={`py-4 ${flash ? 'anim-flash' : ''}`} data-testid="bill-item">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[1.15rem] font-medium text-ink">{name}</p>
          <p className="num text-sm text-ink-3">
            {formatQty(item.qtyMilli)} {UNIT_LABEL[item.unit]} × {formatINR(item.ratePaise)}/{UNIT_LABEL[item.unit]}
          </p>
          {item.uncertain && (
            <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-tint px-2.5 py-0.5 text-xs font-medium text-amber">
              <AlertTriangle size={13} aria-hidden /> Please check
            </p>
          )}
        </div>
        <p className="num text-[1.2rem] text-ink" data-testid="line-total">
          {formatINR(item.totalPaise)}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-[auto_1fr_1fr_auto] items-center gap-2">
        <div className="flex items-center rounded-full border border-line bg-paper">
          <button type="button" className="icon-btn h-11 w-11" aria-label={`Decrease ${name}`} onClick={() => setItemQty(item.id, item.qtyMilli - step)} disabled={item.qtyMilli - step <= 0}>
            <Minus size={18} />
          </button>
          <button type="button" className="icon-btn h-11 w-11" aria-label={`Increase ${name}`} onClick={() => setItemQty(item.id, item.qtyMilli + step)}>
            <Plus size={18} />
          </button>
        </div>
        <NumberCell label={`${name} quantity in ${UNIT_LABEL[item.unit]}`} value={formatQty(item.qtyMilli)} onCommit={parseQty} />
        <NumberCell
          label={`${name} rate per ${UNIT_LABEL[item.unit]}`}
          prefix="₹"
          value={String(item.ratePaise / 100)}
          onCommit={(v) => {
            const p = parseRupeeInput(v);
            return p === null ? setItemRate(item.id, -1) : setItemRate(item.id, p);
          }}
        />
        <button type="button" className="icon-btn text-danger" aria-label={`Remove ${name}`} onClick={() => removeDraftItem(item.id)}>
          <Trash2 size={19} />
        </button>
      </div>
    </li>
  );
}

function ProductAdder({ products, lang }: { products: Product[]; lang: Parameters<typeof productName>[1] }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Product | null>(null);
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState('');
  const results = useMemo(() => (query.trim() ? searchProducts(products, query).slice(0, 6) : []), [products, query]);

  const pick = (p: Product) => {
    setPicked(p);
    setQty('1');
    setRate(p.ratePaise !== null ? String(p.ratePaise / 100) : '');
    setQuery('');
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!picked) return;
    const q = Number(qty.replace(',', '.'));
    const r = parseRupeeInput(rate);
    if (!Number.isFinite(q) || q <= 0 || r === null) return;
    if (addProductManual(picked.id, Math.round(q * 1000), r)) setPicked(null);
  };

  return (
    <div className="relative">
      <label htmlFor="product-search" className="sr-only">
        Search products to add
      </label>
      <div className="relative">
        <Search size={19} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          id="product-search"
          data-testid="product-search"
          className="field pl-11"
          placeholder="Add by typing a product — daal, atta…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
        />
      </div>
      {results.length > 0 && (
        <ul className="card absolute inset-x-0 top-full z-20 mt-2 divide-y divide-line overflow-hidden shadow-soft" role="listbox" aria-label="Matching products">
          {results.map((p) => (
            <li key={p.id} role="option" aria-selected={false}>
              <button type="button" className="flex min-h-12 w-full items-center justify-between px-4 text-left hover:bg-sand" onClick={() => pick(p)}>
                <span>
                  {productName(p, lang)} <span className="text-sm text-ink-3">{p.name !== productName(p, lang) ? `· ${p.name}` : ''}</span>
                </span>
                <span className="num text-sm text-ink-3">{p.ratePaise !== null ? `${formatINR(p.ratePaise)}/${UNIT_LABEL[p.unit]}` : 'no rate'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <form onSubmit={add} className="anim-rise mt-3 rounded-2xl border border-emerald/30 bg-emerald-wash p-4" aria-label={`Add ${picked.name}`}>
          <div className="flex items-center justify-between">
            <p className="font-medium text-ink">{productName(picked, lang)}</p>
            <button type="button" className="icon-btn h-9 w-9" onClick={() => setPicked(null)} aria-label="Cancel adding">
              <X size={18} />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="text-sm text-ink-2">
              Qty ({UNIT_LABEL[picked.unit]})
              <input className="field num mt-1" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} data-testid="add-qty" />
            </label>
            <label className="text-sm text-ink-2">
              Rate (₹/{UNIT_LABEL[picked.unit]})
              <input className="field num mt-1" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} data-testid="add-rate" required />
            </label>
            <button type="submit" className="btn btn-primary" data-testid="add-item">
              Add
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function CustomerPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const balances = useMemo(() => allBalances(data), [data]);
  const list = data.customers.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (id: string) => {
    onClose();
    requestCredit(id);
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    const id = addCustomer(newName, '');
    if (id) {
      setNewName('');
      pick(id);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Add to udhaar" title="Which customer?" testId="customer-picker">
      <input className="field" placeholder="Search customers" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
      <ul className="mt-3 divide-y divide-line">
        {list.map((c) => (
          <li key={c.id}>
            <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 text-left" onClick={() => pick(c.id)}>
              <span className="text-[1.05rem] text-ink">{c.name}</span>
              <span className="text-sm text-ink-3">
                owes <Amount paise={balances.get(c.id) ?? 0} className="text-ink-2" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="mt-4 flex gap-2 border-t border-line pt-4">
        <input className="field" placeholder="New customer name" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New customer name" />
        <button className="btn btn-outline shrink-0" type="submit" disabled={newName.trim().length < 2}>
          Add
        </button>
      </form>
    </Sheet>
  );
}

/**
 * Split payment by touch: part paid now (cash or UPI), the rest on a customer's udhaar or by the
 * other mode. Shows the equation before anything is saved; udhaar still asks for confirmation.
 */
function SplitSheet({ open, onClose, totalPaise }: { open: boolean; onClose: () => void; totalPaise: number }) {
  const data = useStore((s) => s.data);
  const balances = useMemo(() => allBalances(data), [data]);
  const [paid, setPaid] = useState('');
  const [paidMethod, setPaidMethod] = useState<PaidMethod>('cash');
  const [rest, setRest] = useState<PaymentMethod>('credit');
  const [customerId, setCustomerId] = useState('');
  const paidPaise = parseRupeeInput(paid);
  const valid = paidPaise !== null && paidPaise > 0 && paidPaise <= totalPaise && rest !== paidMethod && (rest !== 'credit' || customerId !== '');
  const due = paidPaise !== null ? Math.max(0, totalPaise - paidPaise) : totalPaise;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || paidPaise === null) return;
    onClose();
    setPaid('');
    void respond(requestSplit(paidPaise, paidMethod, rest, rest === 'credit' ? customerId : null));
  };
  const restLabel = rest === 'credit' ? 'Udhaar' : rest === 'upi' ? 'UPI' : 'Cash';
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Split payment" title="Part now, rest later" testId="split-sheet">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="split-paid" className="text-ink-2">Paid now</label>
          <div className="mt-1 flex gap-2">
            <input id="split-paid" className="field num" inputMode="decimal" placeholder="₹" value={paid} onChange={(e) => setPaid(e.target.value)} data-testid="split-paid" />
            <select className="field w-32" aria-label="Paid by" value={paidMethod} onChange={(e) => setPaidMethod(e.target.value as PaidMethod)}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="split-rest" className="text-ink-2">The rest goes to</label>
          <select id="split-rest" className="field mt-1" value={rest} onChange={(e) => setRest(e.target.value as PaymentMethod)} data-testid="split-rest">
            <option value="credit">Udhaar (customer account)</option>
            <option value="upi" disabled={paidMethod === 'upi'}>UPI</option>
            <option value="cash" disabled={paidMethod === 'cash'}>Cash</option>
          </select>
        </div>
        {rest === 'credit' && (
          <div>
            <label htmlFor="split-customer" className="text-ink-2">Customer</label>
            <select id="split-customer" className="field mt-1" value={customerId} onChange={(e) => setCustomerId(e.target.value)} data-testid="split-customer">
              <option value="">Choose a customer…</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.note ? ` (${c.note})` : ''} · owes {formatINR(Math.max(0, balances.get(c.id) ?? 0))}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="num rounded-2xl bg-ivory p-4 text-center text-lg text-ink" data-testid="split-equation">
          {formatINR(totalPaise)} = {formatINR(paidPaise ?? 0)} {paidMethod === 'upi' ? 'UPI' : 'cash'} + {formatINR(due)} {restLabel}
        </p>
        {paidPaise !== null && paidPaise > totalPaise && <p className="text-sm text-amber">Paid now cannot be more than the bill.</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={!valid} data-testid="split-save">
          {rest === 'credit' ? 'Review and confirm' : 'Save bill'}
        </button>
      </form>
    </Sheet>
  );
}

export function Billing() {
  const data = useStore((s) => s.data);
  const lastReceipt = useStore((s) => s.lastReceipt);
  const highlight = useStore((s) => s.highlight);
  const { draft, settings, products } = data;
  const totals = totalsOf(draft);
  const [discount, setDiscount] = useState('');
  const [picker, setPicker] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const empty = draft.items.length === 0;
  const nameOf = (i: BillItem) => {
    const p = products.find((x) => x.id === i.productId);
    return p ? productName(p, settings.lang) : i.name;
  };

  const applyDiscount = (e: FormEvent) => {
    e.preventDefault();
    const p = discount.trim() === '' ? 0 : parseRupeeInput(discount);
    if (p === null) return;
    if (setDraftDiscount(p)) setDiscount('');
  };

  const lastBill = lastReceipt ? data.bills.find((b) => b.id === lastReceipt) : undefined;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-[19rem] md:px-10 md:pb-52">
      <PageHeader eyebrow="Current bill" title={<>Bill <span className="num">#{data.billCounter + 1}</span></>}>
        <div className="flex gap-1">
          <button type="button" className="icon-btn" onClick={() => void respond(undoDraft())} aria-label="Undo last change" disabled={!data.draftHistory.length && empty}>
            <Undo2 size={21} />
          </button>
          <button type="button" className="icon-btn" onClick={() => void respond(clearDraft())} aria-label="Clear bill" disabled={empty}>
            <X size={22} />
          </button>
        </div>
      </PageHeader>
      <SyncBadge className="-mt-3 mb-4 md:hidden" />

      {empty && lastBill && (
        <div className="anim-rise mb-4 flex items-center gap-3 rounded-[1.25rem] border border-line bg-emerald-wash p-4" data-testid="bill-saved">
          <CheckCircle2 size={22} className="shrink-0 text-emerald" aria-hidden />
          <p className="min-w-0 flex-1 text-ink">
            <span className="num">{billTitle(lastBill, data.customers.find((c) => c.id === lastBill.customerId)?.name ?? '')}</span> · saved · <span className="num">{formatINR(lastBill.totalPaise)}</span>
          </p>
          <button type="button" className="btn btn-outline shrink-0" onClick={() => openReceipt(lastBill.id)} data-testid="open-receipt">
            <ReceiptText size={18} aria-hidden /> Receipt
          </button>
        </div>
      )}

      <ProductAdder products={products} lang={settings.lang} />

      <section aria-label="Bill items" className="card mt-5 px-5">
        <div className="flex items-baseline justify-between border-b border-line py-3">
          <p className="eyebrow">Items</p>
          <p className="num text-sm text-ink-3" data-testid="item-count">
            {totals.itemCount} item{totals.itemCount === 1 ? '' : 's'}
          </p>
        </div>
        {empty ? (
          <EmptyState icon={<BookUser size={24} />} title="No items yet">
            Tap the microphone and say <span className="italic text-ink-2">“Daal 2 kilo 180, chawal 5 kilo 300”</span>, or search above.
            <button type="button" className="btn btn-outline mt-4" onClick={() => openAssistant(true)}>
              Type a command
            </button>
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {draft.items.map((item) => (
              <ItemRow key={item.id} item={item} name={nameOf(item)} flash={highlight.includes(item.id)} />
            ))}
          </ul>
        )}
      </section>

      {!empty && (
        <section aria-label="Totals" className="card mt-4 px-5 py-3">
          <div className="flex items-baseline justify-between py-2 text-ink-2">
            <span>Subtotal</span>
            <Amount paise={totals.subtotalPaise} />
          </div>
          <form onSubmit={applyDiscount} className="flex items-center justify-between gap-3 py-2">
            <label htmlFor="discount" className="text-ink-2">
              Discount {totals.discountPaise > 0 && <Amount paise={-totals.discountPaise} className="ml-1 text-emerald" />}
            </label>
            <div className="flex gap-2">
              <input id="discount" className="field num h-11 min-h-0 w-28 text-right" inputMode="decimal" placeholder="₹0" value={discount} onChange={(e) => setDiscount(e.target.value)} data-testid="discount-input" />
              <button type="submit" className="btn btn-outline min-h-11">
                Apply
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Sticky payable bar */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-paper/95 backdrop-blur md:bottom-0 md:left-64">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-4 md:px-10">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-sm text-ink-3">Payable</p>
              <p className="num text-[2.2rem] leading-none font-[450] text-ink" data-testid="payable">
                {formatINR(totals.totalPaise)}
              </p>
            </div>
            <div className="flex items-end gap-2">
              <button type="button" className="btn btn-outline min-h-11 px-3 text-sm" onClick={() => setSplitOpen(true)} disabled={empty} data-testid="save-split">
                <Split size={17} aria-hidden /> Split
              </button>
              <MicButton size="inline" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <button type="button" className="btn btn-primary min-h-13" onClick={() => void respond(saveCashBill())} disabled={empty} data-testid="save-cash">
              <Banknote size={20} aria-hidden /> Cash
            </button>
            <button type="button" className="btn btn-outline min-h-13" onClick={() => void respond(saveUpiBill())} disabled={empty} data-testid="save-upi">
              <Smartphone size={20} aria-hidden /> UPI
            </button>
            <button type="button" className="btn btn-amber min-h-13 whitespace-nowrap px-3" onClick={() => setPicker(true)} disabled={empty} data-testid="save-credit" aria-label="Add to Udhaar">
              <BookUser size={20} aria-hidden />
              Udhaar
            </button>
          </div>
        </div>
      </div>

      <CustomerPicker open={picker} onClose={() => setPicker(false)} />
      <SplitSheet open={splitOpen} onClose={() => setSplitOpen(false)} totalPaise={totals.totalPaise} />
    </div>
  );
}
