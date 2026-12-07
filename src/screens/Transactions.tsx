import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRightLeft, BookOpen, ChevronDown, ChevronRight, ReceiptText, RotateCcw, Undo2 } from 'lucide-react';
import { SalesChart } from '../components/SalesChart';
import { Amount, EmptyState, PageHeader } from '../components/ui';
import { productName } from '../domain/catalog';
import { activityFeed, salesByDay, todaySummary, type Activity } from '../domain/reports';
import { moveBill, openReceipt, reverseTransaction, useStore } from '../state/store';
import { billParts } from '../domain/ledger';
import { formatINR, formatQty, UNIT_LABEL } from '../utils/money';
import { dayKey, formatDayLabel, formatTime } from '../utils/time';

const ICON = { bill: ReceiptText, payment: ArrowDownLeft, opening: BookOpen, reversal: Undo2, refund: Undo2 };

export function ActivityRow({ activity: a, subtitle, compact = false }: { activity: Activity; subtitle: string; compact?: boolean }) {
  const data = useStore((s) => s.data);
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
                    {p ? productName(p, data.settings.lang) : i.name} <span className="num text-ink-3">· {formatQty(i.qtyMilli)} {UNIT_LABEL[i.unit]} × {formatINR(i.ratePaise)}</span>
                  </span>
                  <span className="num">{formatINR(i.totalPaise)}</span>
                </li>
              );
            })}
          </ul>
          {bill.split && (
            <p className="num mt-2 border-t border-line pt-2 text-ink-2" data-testid="tx-split">
              Paid: {[bill.split.cashPaise ? `Cash ${formatINR(bill.split.cashPaise)}` : '', bill.split.upiPaise ? `UPI ${formatINR(bill.split.upiPaise)}` : '', bill.split.creditPaise ? `Udhaar ${formatINR(bill.split.creditPaise)}` : ''].filter(Boolean).join(' + ')}
            </p>
          )}
          {bill.voidReason && <p className="mt-2 text-ink-3">Reversed: {bill.voidReason}</p>}
          {bill.correctionOf && <p className="mt-2 text-ink-3">Replaces bill #{data.bills.find((b) => b.id === bill.correctionOf)?.number ?? ''}</p>}
          {bill.discountPaise > 0 && (
            <p className="mt-2 flex justify-between border-t border-line pt-2 text-ink-2">
              <span>Discount</span>
              <span className="num">−{formatINR(bill.discountPaise)}</span>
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

type Filter = 'all' | 'bills' | 'credit' | 'payments';

export function Transactions() {
  const data = useStore((s) => s.data);
  const [filter, setFilter] = useState<Filter>('all');
  const now = useMemo(() => Date.now(), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useMemo(() => todaySummary(data, now), [data, now]);
  const week = useMemo(() => salesByDay(data, now), [data, now]);
  const feed = useMemo(() => activityFeed(data), [data]);
  const filtered = feed.filter((a) =>
    filter === 'bills' ? a.kind === 'bill' : filter === 'credit' ? a.method === 'credit' || a.kind === 'opening' : filter === 'payments' ? a.kind === 'payment' : true,
  );
  const groups = new Map<string, Activity[]>();
  for (const a of filtered) {
    const k = dayKey(a.at);
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow="Reports" title="Sales & payments" />

      {/* Today's three numbers stay pinned while the history scrolls. */}
      <section aria-label="Today" className="sticky top-0 z-10 -mx-4 bg-ivory/95 px-4 py-2 backdrop-blur md:-mx-10 md:px-10" data-testid="daily-summary">
        <dl className="card grid grid-cols-3 divide-x divide-line py-3">
          <div className="min-w-0 px-3 md:px-5">
            <dt className="truncate text-xs font-medium text-ink-3">Sales today</dt>
            <dd className="num mt-0.5 truncate text-[1.35rem] leading-tight text-ink md:text-[1.8rem]" data-testid="summary-sales">
              {formatINR(s.salesPaise)}
            </dd>
          </div>
          <div className="min-w-0 px-3 md:px-5">
            <dt className="truncate text-xs font-medium text-ink-3">Cash in</dt>
            <dd className="num mt-0.5 truncate text-[1.35rem] leading-tight text-emerald md:text-[1.8rem]" data-testid="summary-cash">
              {formatINR(s.cashReceivedPaise)}
            </dd>
          </div>
          <div className="min-w-0 px-3 md:px-5">
            <dt className="truncate text-xs font-medium text-ink-3">Udhaar due</dt>
            <dd className="num mt-0.5 truncate text-[1.35rem] leading-tight text-amber md:text-[1.8rem]" data-testid="summary-outstanding">
              {formatINR(s.outstandingPaise)}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="summary-title" className="card mt-3 p-5 md:p-7">
        <h2 id="summary-title" className="h-section">
          Today’s breakdown
        </h2>
        <p className="mt-1 text-sm text-ink-3">India time. Sales, cash in hand and udhaar are counted separately; UPI goes to the bank.</p>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <dl className="space-y-2 text-[0.95rem]">
            <p className="eyebrow">Sales · <span className="num">{s.billCount}</span> bill{s.billCount === 1 ? '' : 's'}</p>
            <div className="flex justify-between text-ink-2">
              <dt>Cash sales</dt>
              <dd className="num">{formatINR(s.cashSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>UPI sales</dt>
              <dd className="num">{formatINR(s.upiSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>Udhaar sales</dt>
              <dd className="num">{formatINR(s.creditSalesPaise)}</dd>
            </div>
          </dl>
          <dl className="space-y-2 border-t border-line pt-5 text-[0.95rem] md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <p className="eyebrow">Cash in the drawer</p>
            <div className="flex justify-between text-ink-2">
              <dt>From cash sales</dt>
              <dd className="num">{formatINR(s.cashSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>Udhaar repaid in cash</dt>
              <dd className="num" data-testid="summary-repayments">
                {formatINR(s.cashRepaymentsPaise)}
              </dd>
            </div>
            {s.cashRefundsPaise > 0 && (
              <div className="flex justify-between text-ink-2">
                <dt>Advances given back</dt>
                <dd className="num" data-testid="summary-refunds">−{formatINR(s.cashRefundsPaise)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-line pt-2 font-medium text-ink">
              <dt>Cash in hand</dt>
              <dd className="num" data-testid="summary-cash-net">{formatINR(s.cashReceivedPaise)}</dd>
            </div>
            <p className="eyebrow pt-3">UPI to the bank</p>
            <div className="flex justify-between text-ink-2">
              <dt>UPI sales</dt>
              <dd className="num">{formatINR(s.upiSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>Udhaar repaid by UPI</dt>
              <dd className="num" data-testid="summary-upi-repayments">{formatINR(s.upiRepaymentsPaise)}</dd>
            </div>
            {s.upiRefundsPaise > 0 && (
              <div className="flex justify-between text-ink-2">
                <dt>Advances given back</dt>
                <dd className="num">−{formatINR(s.upiRefundsPaise)}</dd>
              </div>
            )}
          </dl>
        </div>
        <a href="#/customers" className="link-quiet mt-3">
          See who owes <ChevronRight size={16} aria-hidden />
        </a>

        <div className="mt-6 border-t border-line pt-6">
          <p className="eyebrow mb-4">Sales · last 7 days</p>
          <SalesChart days={week} />
        </div>
      </section>

      <h2 className="h-section mt-10 px-1">History</h2>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="Filter transactions">
        {(
          [
            ['all', 'All'],
            ['bills', 'Bills'],
            ['credit', 'Udhaar'],
            ['payments', 'Payments'],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>

      {[...groups.entries()].map(([day, items]) => (
        <section key={day} className="mt-6" aria-label={formatDayLabel(day, now)}>
          <h3 className="px-1 font-sans text-sm font-semibold tracking-wide text-ink-3 uppercase">{formatDayLabel(day, now)}</h3>
          <ul className="card mt-2 divide-y divide-line px-5">
            {items.map((a) => (
              <ActivityRow key={a.id} activity={a} subtitle={formatTime(a.at)} />
            ))}
          </ul>
        </section>
      ))}
      {!filtered.length && <EmptyState icon={<ReceiptText size={24} />} title="Nothing here yet" />}
    </div>
  );
}
