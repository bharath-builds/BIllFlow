import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, BellRing, ChevronRight, HandCoins, Pencil, Phone, Plus, Search, Users } from 'lucide-react';
import { Amount, EmptyState, PageHeader, Sheet } from '../components/ui';
import { allBalances, balanceOf, customerEntries } from '../domain/ledger';
import { addCustomer, openReminder, requestPayment, saveCustomerNote, savePhone, useStore } from '../state/store';
import { navigate } from '../state/router';
import type { LedgerEntry } from '../types';
import { formatINR, parseRupeeInput } from '../utils/money';
import { formatDate, formatTime } from '../utils/time';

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
      <div className="mt-3 flex gap-2" role="group" aria-label="Filter customers">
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
            <a href={`#/customers/${c.id}`} className="flex min-h-16 items-center justify-between gap-3 py-3" data-testid={`customer-${c.name}`}>
              <span className="min-w-0">
                <span className="block text-[1.1rem] text-ink">{c.name}{c.note && <span className="text-sm text-ink-3"> · {c.note}</span>}</span>
                <span className="num block text-sm text-ink-3">{c.phone ? `+91 ${c.phone}` : 'No phone'}</span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-right">
                  <Amount paise={bal} className={`block text-[1.1rem] ${bal > 0 ? 'text-ink' : 'text-ink-3'}`} />
                  <span className="block text-xs text-ink-3">{bal > 0 ? 'pending' : 'settled'}</span>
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
};

export function CustomerProfile({ id }: { id: string }) {
  const data = useStore((s) => s.data);
  const customer = data.customers.find((c) => c.id === id);
  const [amount, setAmount] = useState('');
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
  const credits = entries.filter((e) => e.kind === 'credit' || e.kind === 'opening');
  const payments = entries.filter((e) => e.kind === 'payment');

  const pay = (e: FormEvent) => {
    e.preventDefault();
    const p = parseRupeeInput(amount);
    if (p === null || p <= 0) return;
    requestPayment(id, p);
    setAmount('');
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
        <h1 className="text-display text-ink">{customer.name}</h1>
        <input
          className="field mt-2 max-w-sm text-sm"
          defaultValue={customer.note ?? ''}
          placeholder="Add a note to tell same-name customers apart"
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
        <p className={`num mt-1 text-[2.8rem] leading-none font-[430] ${balance > 0 ? 'text-ink' : 'text-emerald'}`} data-testid="customer-balance">
          {formatINR(balance)}
        </p>
        <form onSubmit={pay} className="mt-6 flex gap-2">
          <label htmlFor="pay-amount" className="sr-only">
            Payment amount
          </label>
          <input id="pay-amount" className="field num" inputMode="decimal" placeholder="Amount received ₹" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="pay-amount" />
          <button className="btn btn-primary shrink-0" type="submit" disabled={balance <= 0 || !amount.trim()} data-testid="record-payment">
            <HandCoins size={19} aria-hidden /> Record payment
          </button>
        </form>
        <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => openReminder(id)} disabled={balance <= 0} data-testid="send-reminder">
          <BellRing size={18} aria-hidden /> Send reminder
        </button>
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <HistoryList title="Credit purchases" entries={credits} empty="No credit purchases." />
        <HistoryList title="Repayments" entries={payments} empty="No repayments yet." />
      </div>
      {entries.some((e) => e.kind === 'reversal') && (
        <div className="mt-6">
          <HistoryList title="Reversals" entries={entries.filter((e) => e.kind === 'reversal')} empty="" />
        </div>
      )}
    </div>
  );
}

function HistoryList({ title, entries, empty }: { title: string; entries: LedgerEntry[]; empty: string }) {
  return (
    <section aria-label={title}>
      <h2 className="px-1 text-[1.5rem] text-ink">{title}</h2>
      <ul className="card mt-3 divide-y divide-line px-5">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 py-3">
            <span>
              <span className="block text-ink">{e.note && e.kind !== 'payment' ? e.note : ENTRY_LABEL[e.kind]}</span>
              <span className="num block text-sm text-ink-3">
                {formatDate(e.createdAt)} · {formatTime(e.createdAt)}
              </span>
            </span>
            <Amount paise={e.amountPaise} signed className={e.amountPaise < 0 ? 'text-emerald' : 'text-ink'} />
          </li>
        ))}
        {!entries.length && <li className="py-4 text-sm text-ink-3">{empty}</li>}
      </ul>
    </section>
  );
}
