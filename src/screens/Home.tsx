import { useEffect, useMemo, useState } from 'react';
import { businessOf } from '../domain/business';
import { profileOf } from '../data/businesses';
import { ArrowLeft, ChevronRight, Keyboard, Package, PackagePlus, ReceiptText, Settings } from 'lucide-react';
import { SyncBadge } from '../components/SyncBadge';
import { CurrentBillCard } from '../components/CurrentBillCard';
import { DemoGuide } from '../components/DemoGuide';
import { FirstBill } from '../components/FirstBill';
import { MicButton } from '../components/MicButton';
import { Amount, Eyebrow } from '../components/ui';
import { activeProducts, productName } from '../domain/catalog';
import { allBalances } from '../domain/ledger';
import { activityFeed, todaySummary } from '../domain/reports';
import { openAssistant, useStore } from '../state/store';
import { getPack } from '../voice/languages';
import { formatTime, greetingKey } from '../utils/time';
import { ActivityRow } from './Transactions';

function useRotatingExample(examples: string[]) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((n) => (n + 1) % examples.length), 3200);
    return () => clearInterval(t);
  }, [examples.length]);
  return examples[i % examples.length];
}

export function Home() {
  const data = useStore((s) => s.data);
  const status = useStore((s) => s.voice.status);
  const isDemo = useStore((s) => s.scope === 'demo');
  const { lang, shopName, demoMode } = data.settings;
  const pack = getPack(lang);
  // Recompute 'today' whenever records change.
  const now = useMemo(() => Date.now(), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const summary = useMemo(() => todaySummary(data, now), [data, now]);
  const feed = useMemo(() => activityFeed(data).slice(0, 5), [data]);
  const owing = useMemo(() => {
    const bal = allBalances(data);
    return data.customers
      .map((c) => ({ c, bal: bal.get(c.id) ?? 0 }))
      .filter((x) => x.bal > 0)
      .sort((a, b) => b.bal - a.bal);
  }, [data]);
  // A real shop gets examples with its own products, not the sample shop's.
  const own = useMemo(() => {
    if (isDemo) return null;
    const live = activeProducts(data.products).slice(0, 3);
    return live.length ? live.map((p, i) => `${productName(p, lang)} ${i + 1} ${pack.unitNames[p.unit]}`) : null;
  }, [isDemo, data.products, lang, pack]);
  const example = useRotatingExample(own ?? profileOf(businessOf(data.settings.category)).examples[lang]);
  const draftCount = data.draft.items.length;
  // The current-bill card shows once there are items, or when the shopkeeper asks to add by hand.
  const [manual, setManual] = useState(false);

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 md:px-10 md:pb-16">
      <header className="pt-8 md:pt-12">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Eyebrow className="truncate">{shopName}</Eyebrow>
            <SyncBadge className="mt-1 md:hidden" />
          </div>
          {/* Phones have no sidebar, so the way back to the welcome page sits here, next to Settings. */}
          <div className="-mt-2 -mr-2 flex shrink-0 items-center gap-1 md:hidden">
            <a href="#/welcome" className="chip px-3.5" aria-label="Welcome page" data-testid="home-welcome-top">
              <ArrowLeft size={16} strokeWidth={1.8} aria-hidden /> Welcome
            </a>
            <a href="#/settings" className="icon-btn" aria-label="Settings" data-testid="home-settings">
              <Settings size={22} strokeWidth={1.8} aria-hidden />
            </a>
          </div>
        </div>
        <h1 className="mt-3 text-display text-ink" lang={lang}>
          {pack.ui.greeting[greetingKey(now)]}.
        </h1>
      </header>

      {!isDemo && activeProducts(data.products).length === 0 && (
        <a href="#/setup" className="card mt-6 flex items-center gap-4 p-5 transition-colors hover:border-line-strong" data-testid="home-add-products">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-tint text-emerald" aria-hidden>
            <Package size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-ink">Add your products</span>
            <span className="block text-sm text-ink-3">Import your price list or add items, so the assistant bills at your rates.</span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-ink-3" aria-hidden />
        </a>
      )}

      {!isDemo && <FirstBill />}

      {/* Voice hero */}
      <section aria-label="Voice billing" className="flex flex-col items-center pt-8 pb-8 text-center md:pt-10">
        <div className="relative flex items-center justify-center p-4">
          {/* A quiet halo gives the microphone presence without another card. */}
          <span className={`absolute inset-0 rounded-full bg-emerald-tint ${status === 'listening' || status === 'processing' || status === 'speaking' ? 'anim-breathe' : ''}`} aria-hidden />
          <MicButton size="hero" />
        </div>
        <p className="mt-5 font-serif text-[1.9rem] text-ink" lang={status === 'processing' || status === 'speaking' ? undefined : lang} aria-live="polite">
          {status === 'listening' ? pack.ui.listening : status === 'processing' ? 'Working it out…' : status === 'speaking' ? 'Speaking — tap to stop' : pack.ui.tapAndSpeak}
        </p>
        <p className="mt-1.5 min-h-[1.75rem] text-[1.05rem] text-ink-3" aria-live="off">
          Try <span className="italic text-ink-2">“{example}”</span>
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn btn-outline" onClick={() => openAssistant(true)} data-testid="type-command">
            <Keyboard size={18} aria-hidden /> Type a command
          </button>
          {draftCount === 0 && !manual && (
            <button type="button" className="btn btn-outline" onClick={() => setManual(true)} data-testid="home-add-by-hand">
              <PackagePlus size={18} aria-hidden /> Add products by hand
            </button>
          )}
        </div>
      </section>

      {(draftCount > 0 || manual) && <CurrentBillCard />}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.4fr_1fr]">
        {/* Today */}
        <section aria-labelledby="today-title" className="card p-5 md:p-7">
          <div className="flex items-baseline justify-between">
            <h2 id="today-title" className="h-section">
              Today
            </h2>
            <a href="#/transactions" className="link-quiet">
              Full report <ChevronRight size={16} aria-hidden />
            </a>
          </div>
          <div className="mt-4">
            <p className="text-sm text-ink-3">Total sales</p>
            <p className="num mt-1 text-[2.6rem] leading-none font-[430] text-ink" data-testid="today-sales">
              <Amount paise={summary.salesPaise} />
            </p>
            <p className="mt-2 text-sm text-ink-3">
              <span className="num">{summary.billCount}</span> bill{summary.billCount === 1 ? '' : 's'} today
            </p>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-5">
            <div>
              <dt className="text-sm text-ink-3">Cash collected</dt>
              <dd className="num mt-0.5 text-xl text-emerald" data-testid="today-cash">
                <Amount paise={summary.cashReceivedPaise} />
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-3">Credit sales</dt>
              <dd className="num mt-0.5 text-xl text-amber">
                <Amount paise={summary.creditSalesPaise} />
              </dd>
            </div>
          </dl>
        </section>

        {/* Udhaar */}
        <section aria-labelledby="udhaar-title" className="card p-5 md:p-7">
          <div className="flex items-baseline justify-between">
            <h2 id="udhaar-title" className="h-section">
              Udhaar
            </h2>
            <a href="#/customers" className="link-quiet">
              All customers <ChevronRight size={16} aria-hidden />
            </a>
          </div>
          <p className="mt-4 text-sm text-ink-3">Total outstanding</p>
          <p className="num mt-1 text-[2rem] leading-none text-ink" data-testid="outstanding">
            <Amount paise={summary.outstandingPaise} />
          </p>
          <ul className="mt-5 divide-y divide-line border-t border-line">
            {owing.slice(0, 4).map(({ c, bal }) => (
              <li key={c.id}>
                <a href={`#/customers/${c.id}`} className="row-link -mx-2 flex min-h-12 items-center justify-between gap-3 px-2 py-2">
                  <span className="text-ink">{c.name}</span>
                  <span className="flex items-center gap-1">
                    <Amount paise={bal} className="text-ink-2" />
                    <ChevronRight size={16} className="text-ink-3" aria-hidden />
                  </span>
                </a>
              </li>
            ))}
            {!owing.length && <li className="py-3 text-sm text-ink-3">No pending udhaar.</li>}
          </ul>
        </section>
      </div>

      {demoMode && (
        <div className="mt-6">
          <DemoGuide />
        </div>
      )}

      <section aria-labelledby="recent-title" className="mt-6">
        <div className="flex items-baseline justify-between px-1">
          <h2 id="recent-title" className="h-section">
            Recent
          </h2>
          <a href="#/transactions" className="link-quiet">
            View all <ChevronRight size={16} aria-hidden />
          </a>
        </div>
        <ul className="card mt-3 divide-y divide-line px-5">
          {feed.map((a) => (
            <ActivityRow key={a.id} activity={a} subtitle={formatTime(a.at)} compact />
          ))}
          {!feed.length && (
            <li className="flex items-center gap-3 py-5 text-ink-3">
              <ReceiptText size={20} aria-hidden /> No transactions yet.
            </li>
          )}
        </ul>
      </section>

      <p className="mt-10 text-center">
        <a href="#/welcome" data-testid="home-welcome" className="text-sm text-ink-3 underline-offset-4 hover:text-ink hover:underline">
          About BillFlow · Welcome page
        </a>
      </p>
    </div>
  );
}
