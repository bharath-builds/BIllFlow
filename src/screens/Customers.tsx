import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, BellRing, BookOpen, ChevronRight, HandCoins, Pencil, Phone, Plus, RotateCcw, Search, ShoppingBag, Undo2, Users } from 'lucide-react';
import { Amount, EmptyState, Eyebrow, PageHeader, Sheet } from '../components/ui';
import { allBalances, balanceOf, customerEntries } from '../domain/ledger';
import { addCustomer, openReminder, requestPayment, requestRefund, saveCustomerNote, savePhone, useStore } from '../state/store';
import { navigate } from '../state/router';
import type { LedgerEntry, PaidMethod } from '../types';
import { formatINR, parseRupeeInput } from '../utils/money';
import { dayKey, formatDayLabel, formatTime } from '../utils/time';

type Filter = 'all' | 'owes' | 'clear';

export function Customers() {
  const data = useStore((s) => s.data);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const balances = useMemo(() => allBalances(data), [data]);

  const list = data.customers
    .map((c) => ({ c, bal: balances.get(c.id) ?? 0 }))
    .filter(({ c }) => c.name.toLowerCase().includes(query.trim().toLowerCase()) || (c.phone ?? '').includes(query.trim()))
    .filter(({ bal }) => (filter === 'owes' ? bal > 0 : filter === 'clear' ? bal <= 0 : true))
    .sort((a, b) => b.bal - a.bal || a.c.name.localeCompare(b.c.name));

  const create = (e: FormEvent) => {
    e.preventDefault();
    const id = addCustomer(name, phone, note);
    if (id) {
      setAdding(false);
      setName('');
      setPhone('');
      setNote('');
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow="Udhaar ledger" title="Customers">
        <button type="button" className="btn btn-outline" onClick={() => setAdding(true)}>
          <Plus size={18} aria-hidden /> Add
        </button>
      </PageHeader>

      <div className="relative">
        <Search size={19} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input className="field pl-11" placeholder="Search by name or phone" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search customers" />
      </div>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="Filter customers">
        {(
          [
            ['all', 'All'],
            ['owes', 'Owes money'],
            ['clear', 'Settled'],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>

      <ul className="card mt-5 divide-y divide-line px-5">
        {list.map(({ c, bal }) => (
          <li key={c.id}>
            <a href={`#/customers/${c.id}`} className="row-link -mx-2 flex min-h-16 items-center justify-between gap-3 px-2 py-3" data-testid={`customer-${c.name}`}>
              <span className="min-w-0">
                <span className="block text-[1.1rem] text-ink">{c.name}{c.note && <span className="text-sm text-ink-3"> · {c.note}</span>}</span>
                <span className="num block text-sm text-ink-3">{c.phone ? `+91 ${c.phone}` : 'No phone'}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-right">
                  <Amount paise={bal} className={`block text-[1.1rem] ${bal > 0 ? 'text-ink' : 'text-ink-3'}`} />
                  <span className={`block text-xs ${bal > 0 ? 'text-amber' : 'text-ink-3'}`}>{bal > 0 ? 'owes you' : bal < 0 ? 'advance (you owe)' : 'settled'}</span>
                </span>
                <ChevronRight size={18} className="text-ink-3" aria-hidden />
              </span>
            </a>
          </li>
        ))}
        {!list.length && (
          <li>
            <EmptyState icon={<Users size={24} />} title="No customers found" />
          </li>
        )}
      </ul>

      <Sheet open={adding} onClose={() => setAdding(false)} eyebrow="Customers" title="New customer">
        <form onSubmit={create} className="space-y-4 pb-2" id="new-customer">
          <label className="block text-sm font-medium text-ink-2">
            Name
            <input className="field mt-1.5" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} />
          </label>
          <label className="block text-sm font-medium text-ink-2">
            Mobile (optional)
            <input className="field num mt-1.5" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile" />
          </label>
          <label className="block text-sm font-medium text-ink-2">
            Note to tell them apart (optional)
            <input className="field mt-1.5" value={note} onChange={(e) => setNote(e.target.value)} maxLength={40} placeholder="e.g. next street, teacher" data-testid="customer-note" />
          </label>
          <button className="btn btn-primary w-full" type="submit">
            Save customer
          </button>
        </form>
      </Sheet>
    </div>
  );
}

const ENTRY_LABEL: Record<LedgerEntry['kind'], string> = {
  opening: 'Opening balance',
  credit: 'Credit purchase',
  payment: 'Payment received',
  reversal: 'Reversal',
  refund: 'Advance refunded',
};

/** Cash or UPI: asked for every repayment and refund, so the day's cash count adds up. */
function MethodPicker({ value, onChange, label }: { value: PaidMethod; onChange: (m: PaidMethod) => void; label: string }) {
  return (
    <div className="mt-2 flex gap-2" role="group" aria-label={label}>
      {(['cash', 'upi'] as const).map((m) => (
        <button key={m} type="button" className="chip min-h-11 px-5" aria-pressed={value === m} onClick={() => onChange(m)} data-testid={`method-${m}`}>
          {m === 'cash' ? 'Cash' : 'UPI'}
        </button>
      ))}
    </div>
  );
}

export function CustomerProfile({ id }: { id: string }) {
  const data = useStore((s) => s.data);
  const customer = data.customers.find((c) => c.id === id);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaidMethod>('cash');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaidMethod>('cash');
  const [editingPhone, setEditingPhone] = useState(false);
  const [phone, setPhone] = useState(customer?.phone ?? '');
  if (!customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 md:px-10">
        <EmptyState icon={<Users size={24} />} title="Customer not found">
          <a className="text-emerald" href="#/customers">
            Back to customers
          </a>
        </EmptyState>
      </div>
    );
  }
  const balance = balanceOf(data.ledger, id);
  const entries = customerEntries(data.ledger, id);

  const pay = (e: FormEvent) => {
    e.preventDefault();
    const p = parseRupeeInput(amount);
    if (p === null || p <= 0) return;
    requestPayment(id, p, method);
    setAmount('');
  };
  const refund = (e: FormEvent) => {
    e.preventDefault();
    const p = parseRupeeInput(refundAmount);
    if (p === null || p <= 0) return;
    requestRefund(id, p, refundMethod);
    setRefundAmount('');
  };
  const savePhoneNow = (e: FormEvent) => {
    e.preventDefault();
    if (savePhone(id, phone)) setEditingPhone(false);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 md:px-10">
      <button type="button" className="btn btn-quiet -ml-3 mt-4" onClick={() => navigate('customers')}>
        <ArrowLeft size={18} aria-hidden /> Customers
      </button>
      <header className="pt-2 pb-6">
        <Eyebrow className="mb-1">Udhaar account</Eyebrow>
        <h1 className="text-display text-ink">{customer.name}</h1>
        <input
          className="field-quiet mt-1 max-w-sm text-sm"
          defaultValue={customer.note ?? ''}
          placeholder="+ Add a note (area, surname)"
          aria-label="Customer note"
          maxLength={40}
          onBlur={(e) => e.target.value !== (customer.note ?? '') && saveCustomerNote(customer.id, e.target.value)}
        />
        {editingPhone ? (
          <form onSubmit={savePhoneNow} className="mt-3 flex max-w-sm gap-2">
            <input className="field num" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Mobile number" autoFocus />
            <button className="btn btn-primary" type="submit">
              Save
            </button>
          </form>
        ) : (
          <button type="button" className="mt-2 inline-flex min-h-11 items-center gap-2 text-ink-2" onClick={() => setEditingPhone(true)}>
            <Phone size={16} aria-hidden />
            <span className="num">{customer.phone ? `+91 ${customer.phone}` : 'Add phone number'}</span>
            <Pencil size={14} className="text-ink-3" aria-hidden />
          </button>
        )}
      </header>

      <section className="card p-6" aria-label="Balance">
        <p className="text-sm text-ink-3">Outstanding balance</p>
        <p className={`num mt-1 text-[2.8rem] leading-none font-[430] ${balance > 0 ? 'text-ink' : balance < 0 ? 'text-amber' : 'text-emerald'}`} data-testid="customer-balance">
          {formatINR(Math.abs(balance))}
        </p>
        <p className="mt-2 text-sm text-ink-3" data-testid="balance-meaning">
          {balance > 0
            ? `${customer.name} owes you this amount.`
            : balance < 0
              ? `Advance: ${customer.name} paid this much more than they owe. Give it back below, or it comes off their next udhaar.`
              : 'Nothing pending. All settled.'}
        </p>
        {balance < 0 && (
          <form onSubmit={refund} className="mt-5 rounded-2xl border border-line p-4" data-testid="refund-form">
            <label htmlFor="refund-amount" className="text-sm font-medium text-ink-2">
              Money given back
            </label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg text-ink-3">₹</span>
              <input id="refund-amount" className="field num pl-9 text-lg" inputMode="decimal" placeholder={String(-balance / 100)} value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} data-testid="refund-amount" autoComplete="off" />
            </div>
            <MethodPicker value={refundMethod} onChange={setRefundMethod} label="Refund paid by" />
            <button className="btn btn-outline mt-3 min-h-12 w-full" type="submit" disabled={!refundAmount.trim()} data-testid="record-refund">
              <Undo2 size={18} aria-hidden /> Record refund
            </button>
          </form>
        )}
        <form onSubmit={pay} className="mt-6">
          <label htmlFor="pay-amount" className="text-sm font-medium text-ink-2">
            Payment received
          </label>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg text-ink-3">₹</span>
            <input id="pay-amount" className="field num pl-9 text-lg" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="pay-amount" autoComplete="off" />
          </div>
          <MethodPicker value={method} onChange={setMethod} label="Payment received by" />
          {balance > 0 && (
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Quick amounts">
              {[...new Set([balance, Math.round(balance / 200) * 100])].filter((n) => n > 0).map((n) => (
                <button key={n} type="button" className="chip num" aria-pressed={parseRupeeInput(amount) === n} onClick={() => setAmount(String(n / 100))}>
                  {n === balance ? `Full ${formatINR(n)}` : `Half ${formatINR(n)}`}
                </button>
              ))}
            </div>
          )}
          <button className="btn btn-primary mt-3 min-h-13 w-full" type="submit" disabled={balance <= 0 || !amount.trim()} data-testid="record-payment">
            <HandCoins size={19} aria-hidden /> Record payment
          </button>
        </form>
        <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => openReminder(id)} disabled={balance <= 0} data-testid="send-reminder">
          <BellRing size={18} aria-hidden /> Send reminder
        </button>
      </section>

      <Khata entries={entries} />
    </div>
  );
}

const ENTRY_ICON = { opening: BookOpen, credit: ShoppingBag, payment: HandCoins, reversal: RotateCcw, refund: Undo2 } as const;

/**
 * The khata: every entry for this customer, newest first and grouped by day, with the balance
 * after each one — the way a paper ledger is read.
 */
function Khata({ entries }: { entries: LedgerEntry[] }) {
  // Running balance is built oldest → newest, then shown newest first.
  const after = new Map<string, number>();
  let running = 0;
  for (const e of [...entries].sort((a, b) => a.createdAt - b.createdAt)) {
    running += e.amountPaise;
    after.set(e.id, running);
  }
  const days = new Map<string, LedgerEntry[]>();
  for (const e of entries) {
    const k = dayKey(e.createdAt);
    days.set(k, [...(days.get(k) ?? []), e]);
  }
  return (
    <section aria-labelledby="khata-title" className="mt-8">
      <div className="flex items-baseline justify-between px-1">
        <h2 id="khata-title" className="h-section">
          Khata
        </h2>
        <span className="text-sm text-ink-3">
          <span className="num">{entries.length}</span> {entries.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>
      {!entries.length && <p className="card mt-3 p-5 text-ink-3">No udhaar or payments yet.</p>}
      {[...days.entries()].map(([day, list]) => (
        <div key={day} className="mt-4">
          <h3 className="num px-1 font-sans text-xs font-semibold tracking-[0.08em] text-ink-3 uppercase">{formatDayLabel(day, Date.now())}</h3>
          <ul className="card mt-2 divide-y divide-line px-5">
            {list.map((e) => {
              const Icon = ENTRY_ICON[e.kind];
              const inflow = e.amountPaise < 0;
              return (
                <li key={e.id} className="flex items-center gap-3 py-3" data-testid="khata-entry">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${inflow ? 'bg-emerald-tint text-emerald' : e.kind === 'reversal' ? 'bg-sand text-ink-3' : 'bg-amber-tint text-amber'}`} aria-hidden>
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-ink">{e.note || ENTRY_LABEL[e.kind]}</span>
                    <span className="num block text-sm text-ink-3">{formatTime(e.createdAt)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <Amount paise={e.amountPaise} signed className={`block text-[1.05rem] ${inflow ? 'text-emerald' : 'text-ink'}`} />
                    <span className="num block text-xs text-ink-3">bal {formatINR(after.get(e.id) ?? 0)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
