import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, BookUser, Banknote, CheckCircle2, Minus, Plus, ReceiptText, Smartphone, Split, Trash2, Undo2, X } from 'lucide-react';
import { MicButton } from '../components/MicButton';
import { ProductAdder } from '../components/ProductAdder';
import { SwipeToRemove } from '../components/SwipeToRemove';
import { SyncBadge } from '../components/SyncBadge';
import { Amount, EmptyState, PageHeader, Segmented, Sheet } from '../components/ui';
import { totalsOf } from '../domain/billing';
import { productName } from '../domain/catalog';
import { allBalances } from '../domain/ledger';
import {
  addCustomer,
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
import type { BillItem, PaidMethod, PaymentMethod } from '../types';
import { billTitle } from '../domain/reports';
import { formatINR, formatQty, parseRupeeInput, UNIT_LABEL } from '../utils/money';

const STEP: Record<string, number> = { kg: 500, l: 500, g: 50_000, ml: 100_000, packet: 1000, piece: 1000, dozen: 1000 };

/** Commit-on-blur numeric input so typing "1." doesn't fight re-renders. */
function NumberCell({ value, onCommit, label, prefix, suffix, className = '', bare = false, testId }: { value: string; onCommit: (v: string) => boolean | void; label: string; prefix?: string; suffix?: string; className?: string; bare?: boolean; testId?: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const commit = () => {
    if (draft === value) return;
    if (onCommit(draft) === false) setDraft(value);
  };
  return (
    <span className={`relative inline-flex ${className}`}>
      {prefix && <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3">{prefix}</span>}
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-ink-3">{suffix}</span>}
      <input
        aria-label={label}
        data-testid={testId}
        inputMode="decimal"
        className={`num h-11 w-full min-w-0 rounded-xl border ${bare ? 'border-transparent bg-transparent text-center' : 'border-line bg-paper text-right'} text-[1.02rem] transition-[border-color,box-shadow] focus:border-emerald focus:shadow-[0_0_0_3px_var(--color-emerald-tint)] focus:outline-none ${prefix ? 'pl-6' : bare ? 'pl-1' : 'pl-2'} ${suffix ? 'pr-9' : bare ? 'pr-1' : 'pr-2.5'}`}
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
    <div className={`px-5 py-4 ${flash ? 'anim-flash' : ''}`} data-testid="bill-item">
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
      {/* One line of controls: − qty +, rate, remove. Fits a 360px phone without clipping. */}
      <div className="mt-3 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-full border border-line bg-paper sm:flex-none">
          <button type="button" className="icon-btn h-11 w-11 shrink-0" aria-label={`Decrease ${name}`} onClick={() => setItemQty(item.id, item.qtyMilli - step)} disabled={item.qtyMilli - step <= 0}>
            <Minus size={18} />
          </button>
          <NumberCell
            className="min-w-0 flex-1 sm:w-24 sm:flex-none"
            bare
            label={`${name} quantity in ${UNIT_LABEL[item.unit]}`}
            value={formatQty(item.qtyMilli)}
            onCommit={parseQty}
          />
          <button type="button" className="icon-btn h-11 w-11 shrink-0" aria-label={`Increase ${name}`} onClick={() => setItemQty(item.id, item.qtyMilli + step)}>
            <Plus size={18} />
          </button>
        </div>
        <NumberCell
          className="w-[6.25rem] shrink-0 sm:w-32"
          label={`${name} rate per ${UNIT_LABEL[item.unit]}`}
          prefix="₹"
          value={String(item.ratePaise / 100)}
          onCommit={(v) => {
            const p = parseRupeeInput(v);
            return p === null ? setItemRate(item.id, -1) : setItemRate(item.id, p);
          }}
        />
        <button type="button" className="icon-btn h-11 w-11 shrink-0 text-danger sm:ml-auto" aria-label={`Remove ${name}`} onClick={() => removeDraftItem(item.id)}>
          <Trash2 size={19} />
        </button>
      </div>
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
  const choosePaid = (m: PaidMethod) => {
    setPaidMethod(m);
    if (rest === m) setRest('credit');
  };
  // Quick amounts: half the bill, and round notes smaller than it.
  const half = Math.round(totalPaise / 200) * 100;
  const quick = [...new Set([half, ...[10_000, 20_000, 50_000, 100_000, 200_000].filter((n) => n < totalPaise)])]
    .filter((n) => n > 0 && n < totalPaise)
    .sort((a, b) => a - b)
    .slice(0, 4);
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Split payment" title="Part now, rest later" testId="split-sheet">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="split-paid" className="text-sm font-medium text-ink-2">
            Paid now
          </label>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg text-ink-3">₹</span>
            <input id="split-paid" className="field num pl-9 text-lg" inputMode="decimal" placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} data-testid="split-paid" autoComplete="off" />
          </div>
          {quick.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Quick amounts">
              {quick.map((q) => (
                <button key={q} type="button" className="chip num min-h-10" aria-pressed={paidPaise === q} onClick={() => setPaid(String(q / 100))}>
                  {q === half ? `Half ${formatINR(q)}` : formatINR(q)}
                </button>
              ))}
            </div>
          )}
          <Segmented
            className="mt-3"
            label="Paid by"
            value={paidMethod}
            onChange={choosePaid}
            options={[
              { value: 'cash', label: <><Banknote size={17} aria-hidden /> Cash</> },
              { value: 'upi', label: <><Smartphone size={17} aria-hidden /> UPI</> },
            ]}
          />
        </div>
        <div>
          <p id="split-rest-label" className="text-sm font-medium text-ink-2">
            The rest goes to
          </p>
          <Segmented
            className="mt-1.5"
            label="The rest goes to"
            testId="split-rest"
            value={rest}
            onChange={setRest}
            options={[
              { value: 'credit', label: <><BookUser size={17} aria-hidden /> Udhaar</> },
              { value: 'upi', label: 'UPI', disabled: paidMethod === 'upi' },
              { value: 'cash', label: 'Cash', disabled: paidMethod === 'cash' },
            ]}
          />
        </div>
        {rest === 'credit' && (
          <div>
            <label htmlFor="split-customer" className="text-sm font-medium text-ink-2">
              Customer
            </label>
            <select id="split-customer" className="field mt-1.5" value={customerId} onChange={(e) => setCustomerId(e.target.value)} data-testid="split-customer">
              <option value="">Choose a customer…</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.note ? ` (${c.note})` : ''} · owes {formatINR(Math.max(0, balances.get(c.id) ?? 0))}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="rounded-2xl bg-ivory p-4" aria-live="polite">
          <p className="num text-center text-lg text-ink" data-testid="split-equation">
            {formatINR(totalPaise)} = {formatINR(paidPaise ?? 0)} {paidMethod === 'upi' ? 'UPI' : 'cash'} + {formatINR(due)} {restLabel}
          </p>
          {paidPaise !== null && paidPaise > totalPaise && <p className="mt-1 text-center text-sm text-danger">Paid now cannot be more than the bill.</p>}
        </div>
        <button type="submit" className="btn btn-primary min-h-13 w-full" disabled={!valid} data-testid="split-save">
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
  const [discountOpen, setDiscountOpen] = useState(false);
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
    <div className="billing-page mx-auto max-w-3xl px-4 pb-[19rem] md:px-10 md:pb-52">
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
              <li key={item.id} className="-mx-5">
                <SwipeToRemove onRemove={() => removeDraftItem(item.id)}>
                  <ItemRow item={item} name={nameOf(item)} flash={highlight.includes(item.id)} />
                </SwipeToRemove>
              </li>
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
          {/* Discount is rare: one quiet line until it is wanted. */}
          {discountOpen || totals.discountPaise > 0 ? (
            <form onSubmit={applyDiscount} className="flex items-center justify-between gap-3 py-2">
              <label htmlFor="discount" className="text-ink-2">
                Discount {totals.discountPaise > 0 && <Amount paise={-totals.discountPaise} className="ml-1 text-emerald" />}
              </label>
              <div className="flex gap-2">
                <input id="discount" className="field num h-11 min-h-0 w-28 text-right" inputMode="decimal" placeholder="₹0" value={discount} onChange={(e) => setDiscount(e.target.value)} data-testid="discount-input" autoFocus={discountOpen && totals.discountPaise === 0} />
                <button type="submit" className="btn btn-outline btn-sm">
                  Apply
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="link-quiet -ml-1 px-1" onClick={() => setDiscountOpen(true)} data-testid="add-discount">
              <Plus size={16} aria-hidden /> Add discount
            </button>
          )}
          <div className="mt-1 flex items-baseline justify-between border-t border-line py-2.5 font-medium text-ink">
            <span>Total</span>
            <Amount paise={totals.totalPaise} className="text-lg" />
          </div>
        </section>
      )}

      {/* Sticky payable bar */}
      <div className="payable-bar fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-paper/95 backdrop-blur md:bottom-0 md:left-64">
        <div className="mx-auto flex max-w-3xl flex-col gap-2.5 px-4 pt-3 pb-3.5 md:px-10 md:py-4">
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
            <div className="min-w-0">
              <p className="text-sm text-ink-3">
                Payable{totals.discountPaise > 0 && <span className="num"> · {formatINR(totals.discountPaise)} off</span>}
              </p>
              <p className="num text-[2.2rem] leading-none font-[450] text-ink" data-testid="payable">
                {formatINR(totals.totalPaise)}
              </p>
            </div>
            <div className="ml-auto flex items-end gap-2">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setSplitOpen(true)} disabled={empty} data-testid="save-split">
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
