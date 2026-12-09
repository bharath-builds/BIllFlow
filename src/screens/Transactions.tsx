import { useMemo, useState } from 'react';
import { ChevronRight, ReceiptText, Search, TrendingUp } from 'lucide-react';
import { ActivityRow } from '../components/ActivityRow';
import { PaymentMixBar, SalesChart } from '../components/SalesChart';
import { EmptyState, PageHeader } from '../components/ui';
import { productName } from '../domain/catalog';
import { activityFeed, periodDays, salesByDay, summaryForDays, todaySummary, type Activity } from '../domain/reports';
import { useStore } from '../state/store';
import type { ReportPeriod } from '../types';
import { digitalMethodLabel, formatMoney } from '../utils/money';
import { dayKey, formatDayLabel, formatTime, lastDayKeys } from '../utils/time';

type Filter = 'all' | 'bills' | 'credit' | 'payments';
type AnalyticsRange = 'today' | 'week' | '30d' | 'month';

export function Transactions() {
  const data = useStore((s) => s.data);
  const currency = data.settings.currency ?? 'INR';
  const digitalLabel = digitalMethodLabel(currency);
  const fmt = (paise: number) => formatMoney(paise, currency);
  const [filter, setFilter] = useState<Filter>('all');
  const [range, setRange] = useState<AnalyticsRange>('week');
  const [query, setQuery] = useState('');
  const now = useMemo(() => Date.now(), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useMemo(() => todaySummary(data, now), [data, now]);

  const activeDays = useMemo(() => {
    if (range === '30d') return new Set(lastDayKeys(now, 30));
    return periodDays(range as ReportPeriod, now);
  }, [range, now]);
  const periodStats = useMemo(() => summaryForDays(data, activeDays, range), [data, activeDays, range]);
  const chartDays = useMemo(() => salesByDay(data, now, range === '30d' || range === 'month' ? 30 : 7), [data, now, range]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; totalPaise: number; count: number }>();
    for (const b of data.bills) {
      if (b.voidedAt || !activeDays.has(dayKey(b.createdAt))) continue;
      for (const it of b.items) {
        const p = it.productId ? data.products.find((x) => x.id === it.productId) : undefined;
        const label = p ? productName(p, data.settings.lang) : it.name;
        const key = it.productId ?? label.toLowerCase();
        const prev = map.get(key) ?? { name: label, totalPaise: 0, count: 0 };
        prev.totalPaise += it.totalPaise;
        prev.count += 1;
        map.set(key, prev);
      }
    }
    return [...map.values()].sort((a, b) => b.totalPaise - a.totalPaise).slice(0, 5);
  }, [data.bills, data.products, data.settings.lang, activeDays]);

  const feed = useMemo(() => activityFeed(data), [data]);
  const filtered = feed
    .filter((a) => (filter === 'bills' ? a.kind === 'bill' : filter === 'credit' ? a.method === 'credit' || a.kind === 'opening' : filter === 'payments' ? a.kind === 'payment' : true))
    .filter((a) => !query.trim() || a.title.toLowerCase().includes(query.trim().toLowerCase()));
  const groups = new Map<string, Activity[]>();
  for (const a of filtered) {
    const k = dayKey(a.at);
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  const topMax = Math.max(...topProducts.map((p) => p.totalPaise), 1);

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow="Reports &amp; analytics" title="Sales &amp; payments" />

      {/* Today's three numbers stay pinned while the history scrolls. */}
      <section aria-label="Today" className="sticky top-0 z-10 -mx-4 bg-ivory/95 px-4 py-2 backdrop-blur md:-mx-10 md:px-10" data-testid="daily-summary">
        <dl className="card grid grid-cols-3 divide-x divide-line py-3">
          <div className="min-w-0 px-3 md:px-5">
            <dt className="truncate text-xs font-medium text-ink-3">Sales today</dt>
            <dd className="num mt-0.5 truncate text-[1.35rem] leading-tight text-ink md:text-[1.8rem]" data-testid="summary-sales">
              {fmt(s.salesPaise)}
            </dd>
          </div>
          <div className="min-w-0 px-3 md:px-5">
            <dt className="truncate text-xs font-medium text-ink-3">Cash in</dt>
            <dd className="num mt-0.5 truncate text-[1.35rem] leading-tight text-emerald md:text-[1.8rem]" data-testid="summary-cash">
              {fmt(s.cashReceivedPaise)}
            </dd>
          </div>
          <div className="min-w-0 px-3 md:px-5">
            <dt className="truncate text-xs font-medium text-ink-3">Udhaar due</dt>
            <dd className="num mt-0.5 truncate text-[1.35rem] leading-tight text-amber md:text-[1.8rem]" data-testid="summary-outstanding">
              {fmt(s.outstandingPaise)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Revenue Analytics */}
      <section aria-labelledby="analytics-title" className="card mt-3 p-5 md:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="analytics-title" className="flex items-center gap-2 h-section">
              <TrendingUp size={20} className="text-emerald" aria-hidden /> Revenue analytics
            </h2>
            <p className="mt-0.5 text-sm text-ink-3">Totals exclude reversed bills. Collections against past udhaar are tracked separately.</p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Analytics period">
            {(
              [
                ['today', 'Today'],
                ['week', '7 days'],
                ['30d', '30 days'],
                ['month', 'This month'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" className="chip min-h-9 px-3.5 text-xs" aria-pressed={range === k} onClick={() => setRange(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-line bg-ivory/70 p-3.5">
            <dt className="text-xs text-ink-3">Total revenue</dt>
            <dd className="num mt-1 text-xl font-medium text-ink">{fmt(periodStats.salesPaise)}</dd>
            <dd className="mt-0.5 text-xs text-ink-3">{periodStats.billCount} bills</dd>
          </div>
          <div className="rounded-2xl border border-line bg-ivory/70 p-3.5">
            <dt className="text-xs text-ink-3">Net cash in</dt>
            <dd className="num mt-1 text-xl font-medium text-emerald">{fmt(periodStats.cashReceivedPaise)}</dd>
            <dd className="mt-0.5 text-xs text-ink-3">Drawer net</dd>
          </div>
          <div className="rounded-2xl border border-line bg-ivory/70 p-3.5">
            <dt className="text-xs text-ink-3">Net {digitalLabel}</dt>
            <dd className="num mt-1 text-xl font-medium text-ink">{fmt(periodStats.upiReceivedPaise)}</dd>
            <dd className="mt-0.5 text-xs text-ink-3">{periodStats.upiBillCount} bills</dd>
          </div>
          <div className="rounded-2xl border border-line bg-ivory/70 p-3.5">
            <dt className="text-xs text-ink-3">Udhaar repaid</dt>
            <dd className="num mt-1 text-xl font-medium text-emerald">{fmt(periodStats.repaymentsPaise)}</dd>
            <dd className="mt-0.5 text-xs text-ink-3">{periodStats.repaymentCount} payments</dd>
          </div>
        </dl>

        <div className="mt-6 grid gap-6 border-t border-line pt-6 lg:grid-cols-[1.45fr_1fr]">
          <div>
            <p className="eyebrow mb-3">Sales · last {chartDays.length} days</p>
            <SalesChart days={chartDays} currency={currency} />
          </div>
          <div className="space-y-5 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
            <div>
              <p className="eyebrow mb-2.5">Payment mix</p>
              <PaymentMixBar
                cashPaise={periodStats.cashSalesPaise}
                upiPaise={periodStats.upiSalesPaise}
                creditPaise={periodStats.creditSalesPaise}
                currency={currency}
              />
            </div>
            <div className="border-t border-line pt-4">
              <p className="eyebrow mb-2.5">Top items</p>
              {topProducts.length === 0 ? (
                <p className="text-sm text-ink-3">No items sold in this period.</p>
              ) : (
                <ul className="space-y-2.5">
                  {topProducts.map((p) => (
                    <li key={p.name} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="truncate font-medium text-ink">{p.name}</span>
                        <span className="num shrink-0 text-ink-2">{fmt(p.totalPaise)}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand">
                        <div className="h-full rounded-full bg-emerald/75" style={{ width: `${Math.max(6, Math.round((p.totalPaise / topMax) * 100))}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="summary-title" className="card mt-5 p-5 md:p-7">
        <h2 id="summary-title" className="h-section">
          Today’s cash &amp; bank drawer
        </h2>
        <p className="mt-1 text-sm text-ink-3">Sales, cash in hand and udhaar are counted separately; {digitalLabel} goes to the bank.</p>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <dl className="space-y-2 text-[0.95rem]">
            <p className="eyebrow">Sales · <span className="num">{s.billCount}</span> bill{s.billCount === 1 ? '' : 's'}</p>
            <div className="flex justify-between text-ink-2">
              <dt>Cash sales</dt>
              <dd className="num">{fmt(s.cashSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>{digitalLabel} sales</dt>
              <dd className="num">{fmt(s.upiSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>Udhaar sales</dt>
              <dd className="num">{fmt(s.creditSalesPaise)}</dd>
            </div>
          </dl>
          <dl className="space-y-2 border-t border-line pt-5 text-[0.95rem] md:border-t-0 md:border-l md:pt-0 md:pl-6">
            <p className="eyebrow">Cash in the drawer</p>
            <div className="flex justify-between text-ink-2">
              <dt>From cash sales</dt>
              <dd className="num">{fmt(s.cashSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>Udhaar repaid in cash</dt>
              <dd className="num" data-testid="summary-repayments">
                {fmt(s.cashRepaymentsPaise)}
              </dd>
            </div>
            {s.cashRefundsPaise > 0 && (
              <div className="flex justify-between text-ink-2">
                <dt>Advances given back</dt>
                <dd className="num" data-testid="summary-refunds">−{fmt(s.cashRefundsPaise)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-line pt-2 font-medium text-ink">
              <dt>Cash in hand</dt>
              <dd className="num" data-testid="summary-cash-net">{fmt(s.cashReceivedPaise)}</dd>
            </div>
            <p className="eyebrow pt-3">{digitalLabel} to the bank</p>
            <div className="flex justify-between text-ink-2">
              <dt>{digitalLabel} sales</dt>
              <dd className="num">{fmt(s.upiSalesPaise)}</dd>
            </div>
            <div className="flex justify-between text-ink-2">
              <dt>Udhaar repaid by {digitalLabel}</dt>
              <dd className="num" data-testid="summary-upi-repayments">{fmt(s.upiRepaymentsPaise)}</dd>
            </div>
            {s.upiRefundsPaise > 0 && (
              <div className="flex justify-between text-ink-2">
                <dt>Advances given back</dt>
                <dd className="num">−{fmt(s.upiRefundsPaise)}</dd>
              </div>
            )}
          </dl>
        </div>
        <a href="#/customers" className="link-quiet mt-3">
          See who owes <ChevronRight size={16} aria-hidden />
        </a>
      </section>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-3 px-1">
        <h2 className="h-section">History</h2>
        <div className="relative w-full sm:w-64">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
          <input className="field h-10 min-h-0 pl-9 text-sm" placeholder="Filter by bill # or name" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter history" />
        </div>
      </div>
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
