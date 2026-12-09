import { useEffect, useMemo, useState } from 'react';
import { businessOf } from '../domain/business';
import { profileOf } from '../data/businesses';
import { ArrowLeft, BookUser, ChevronRight, Globe, Keyboard, Package, PackagePlus, ReceiptText, Settings, Smartphone, Sparkles, TrendingUp, Wallet } from 'lucide-react';
import { ActivityRow } from '../components/ActivityRow';
import { SyncBadge } from '../components/SyncBadge';
import { CurrentBillCard } from '../components/CurrentBillCard';
import { DemoGuide } from '../components/DemoGuide';
import { FirstBill } from '../components/FirstBill';
import { MicButton } from '../components/MicButton';
import { PaymentMixBar, SalesChart } from '../components/SalesChart';
import { ThemeToggle } from '../components/ThemeToggle';
import { Amount, Eyebrow } from '../components/ui';
import { activeProducts, productName } from '../domain/catalog';
import { allBalances } from '../domain/ledger';
import { activityFeed, salesByDay, todaySummary } from '../domain/reports';
import { openAssistant, useStore } from '../state/store';
import { submitTyped } from '../state/voiceController';
import { digitalMethodLabel, getCurrencyMeta } from '../utils/money';
import { getBilingualUi } from '../voice/bilingualUi';
import { getPack, LANGUAGES } from '../voice/languages';
import { formatTime, greetingKey } from '../utils/time';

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
  const { lang, shopName, demoMode, currency } = data.settings;
  const activeCurrency = currency ?? 'INR';
  const digitalLabel = digitalMethodLabel(activeCurrency);
  const pack = getPack(lang);
  const bi = getBilingualUi(lang);
  const currencyMeta = getCurrencyMeta(activeCurrency);

  // Recompute 'today' whenever records change.
  const now = useMemo(() => Date.now(), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const gKey = greetingKey(now);
  const primaryGreeting = pack.ui.greeting[gKey];
  const nativeGreeting = bi.nativeGreeting[gKey];
  const showNativeBadge = nativeGreeting !== primaryGreeting;
  const summary = useMemo(() => todaySummary(data, now), [data, now]);
  const week = useMemo(() => salesByDay(data, now, 7), [data, now]);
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
    <div className="mx-auto max-w-6xl px-4 pb-32 md:px-10 md:pb-16">
      <header className="pt-7 md:pt-10">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Eyebrow className="truncate">{shopName}</Eyebrow>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <a
                href="#/settings"
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1 text-xs font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                aria-label="Region, currency and language settings"
                data-testid="home-region-pill"
              >
                <Globe size={13} className="text-emerald" aria-hidden />
                <span>{currencyMeta.regionLabel}</span>
                <span aria-hidden className="text-ink-3">·</span>
                <span className="num">{currencyMeta.symbol.trim()} {currencyMeta.code}</span>
                <span aria-hidden className="text-ink-3">·</span>
                <span lang={lang}>{LANGUAGES[lang].nativeLabel}</span>
              </a>
              <SyncBadge className="md:hidden" />
            </div>
          </div>
          {/* Phones have no sidebar, so Welcome, Theme and Settings sit in the top bar. */}
          <div className="-mt-2 -mr-2 flex shrink-0 items-center gap-1 md:hidden">
            <a href="#/welcome" className="chip px-3.5" aria-label="Welcome page" data-testid="home-welcome-top">
              <ArrowLeft size={16} strokeWidth={1.8} aria-hidden /> Welcome
            </a>
            <ThemeToggle />
            <a href="#/settings" className="icon-btn" aria-label="Settings" data-testid="home-settings">
              <Settings size={22} strokeWidth={1.8} aria-hidden />
            </a>
          </div>
        </div>
        <div className="mt-3">
          {showNativeBadge && (
            <p className="text-sm font-medium text-emerald" lang={lang}>
              {nativeGreeting}
            </p>
          )}
          <h1 className="mt-0.5 text-display text-ink" lang={lang}>
            {primaryGreeting}.
          </h1>
        </div>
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

      {/* Voice billing card on top, followed by live Today metrics */}
      <div className="mt-6 grid grid-cols-1 gap-5">
        {/* Voice hero */}
        <section aria-label="Voice billing" className="card flex flex-col items-center justify-between px-5 py-6 text-center md:px-7">
          <div className="flex w-full items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${
                status === 'listening'
                  ? 'border-emerald/35 bg-emerald-tint text-emerald-deep'
                  : status === 'processing' || status === 'speaking'
                    ? 'border-amber/30 bg-amber-tint text-amber'
                    : 'border-line bg-ivory text-ink-2'
              }`}
              lang={lang}
            >
              <span className={`h-2 w-2 rounded-full ${status === 'listening' ? 'bg-emerald animate-pulse' : status === 'processing' || status === 'speaking' ? 'bg-amber' : 'bg-emerald'}`} aria-hidden />
              {status === 'listening' ? bi.statusListening : status === 'processing' ? 'Working it out…' : status === 'speaking' ? 'Speaking…' : bi.statusReady}
            </span>
            <span className="text-xs font-medium text-ink-3">Voice POS</span>
          </div>

          <div className="my-4 flex flex-col items-center">
            <div className="relative flex items-center justify-center p-3">
              <span className={`absolute inset-0 rounded-full bg-emerald-tint ${status === 'listening' || status === 'processing' || status === 'speaking' ? 'anim-breathe' : ''}`} aria-hidden />
              <MicButton size="hero" className="md:h-28 md:w-28" />
            </div>
            <p className="mt-3 font-serif text-[1.75rem] text-ink" lang={status === 'processing' || status === 'speaking' ? undefined : lang} aria-live="polite">
              {status === 'listening' ? pack.ui.listening : status === 'processing' ? 'Working it out…' : status === 'speaking' ? 'Speaking — tap to stop' : pack.ui.tapAndSpeak}
            </p>
            <p className="mt-1 max-w-md text-sm text-ink-2" lang={lang}>
              {bi.voiceCue}
            </p>
            <p className="mt-1.5 min-h-[1.5rem] text-sm text-ink-3" aria-live="off">
              Try <span className="italic text-ink-2">“{example}”</span>
            </p>
          </div>

          <div className="w-full space-y-3">
            <div className="flex flex-wrap justify-center gap-2" aria-label="Quick voice examples">
              {bi.quickCommands.map((q) => (
                <button
                  key={q.command}
                  type="button"
                  className="chip min-h-10 bg-ivory px-3.5 text-xs hover:border-emerald hover:text-emerald-deep"
                  onClick={() => submitTyped(q.command, 'text')}
                  lang={lang}
                >
                  <Sparkles size={13} className="shrink-0 text-emerald" aria-hidden />
                  {q.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 border-t border-line pt-3">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => openAssistant(true)} data-testid="type-command">
                <Keyboard size={17} aria-hidden /> Type a command
              </button>
              {draftCount === 0 && !manual && (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setManual(true)} data-testid="home-add-by-hand">
                  <PackagePlus size={17} aria-hidden /> Add products by hand
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Fintech KPI Grid */}
        <section aria-label="Today's key metrics" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <div className="kpi-card flex flex-col justify-between">
            <p className="flex items-center justify-between text-xs font-medium text-ink-3">
              <span>Total sales {lang !== 'en' && <span lang={lang}>· {bi.sales}</span>}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-tint text-emerald" aria-hidden>
                <TrendingUp size={14} />
              </span>
            </p>
            <p className="num mt-3 text-[1.85rem] leading-none font-medium text-ink md:text-[2.15rem]" data-testid="today-sales">
              <Amount paise={summary.salesPaise} />
            </p>
            <p className="mt-2.5 text-xs text-ink-3">
              <span className="num font-medium text-ink-2">{summary.billCount}</span> bill{summary.billCount === 1 ? '' : 's'} today
            </p>
          </div>

          <div className="kpi-card flex flex-col justify-between">
            <p className="flex items-center justify-between text-xs font-medium text-ink-3">
              <span>Cash in hand {lang !== 'en' && <span lang={lang}>· {bi.cashCollected}</span>}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-tint text-emerald" aria-hidden>
                <Wallet size={14} />
              </span>
            </p>
            <p className="num mt-3 text-[1.85rem] leading-none font-medium text-emerald md:text-[2.15rem]" data-testid="today-cash">
              <Amount paise={summary.cashReceivedPaise} />
            </p>
            <p className="mt-2.5 text-xs text-ink-3">
              Drawer net today
            </p>
          </div>

          <div className="kpi-card flex flex-col justify-between">
            <p className="flex items-center justify-between text-xs font-medium text-ink-3">
              <span>{digitalLabel} bank</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sand text-ink-2" aria-hidden>
                <Smartphone size={14} />
              </span>
            </p>
            <p className="num mt-3 text-[1.85rem] leading-none font-medium text-ink md:text-[2.15rem]" data-testid="today-upi">
              <Amount paise={summary.upiReceivedPaise} />
            </p>
            <p className="mt-2.5 text-xs text-ink-3">
              <span className="num font-medium text-ink-2">{summary.upiBillCount}</span> {digitalLabel} bill{summary.upiBillCount === 1 ? '' : 's'}
            </p>
          </div>

          <div className="kpi-card flex flex-col justify-between">
            <p className="flex items-center justify-between text-xs font-medium text-ink-3">
              <span>Total outstanding {lang !== 'en' && <span lang={lang}>· {bi.outstanding}</span>}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-tint text-amber" aria-hidden>
                <BookUser size={14} />
              </span>
            </p>
            <p className="num mt-3 text-[1.85rem] leading-none font-medium text-amber md:text-[2.15rem]" data-testid="outstanding">
              <Amount paise={summary.outstandingPaise} />
            </p>
            <p className="mt-2.5 text-xs text-ink-3">
              <span className="num font-medium text-ink-2">{owing.length}</span> customer{owing.length === 1 ? '' : 's'} owe
            </p>
          </div>
        </section>
      </div>

      {(draftCount > 0 || manual) && <div className="mt-6"><CurrentBillCard /></div>}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr]">
        {/* Revenue pulse & payment mix */}
        <section aria-labelledby="today-title" className="card p-5 md:p-6">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 id="today-title" className="h-section inline">
                Revenue &amp; mix
              </h2>
              {lang !== 'en' && (
                <span className="ml-2 text-sm text-ink-3" lang={lang}>
                  {bi.today}
                </span>
              )}
            </div>
            <a href="#/transactions" className="link-quiet shrink-0">
              Full analytics <ChevronRight size={16} aria-hidden />
            </a>
          </div>
          <div className="mt-4">
            <SalesChart days={week} currency={activeCurrency} compact />
          </div>
          <div className="mt-5 border-t border-line pt-4">
            <p className="eyebrow mb-2.5">Today’s payment split</p>
            <PaymentMixBar
              cashPaise={summary.cashSalesPaise}
              upiPaise={summary.upiSalesPaise}
              creditPaise={summary.creditSalesPaise}
              currency={activeCurrency}
            />
          </div>
        </section>

        {/* Udhaar */}
        <section aria-labelledby="udhaar-title" className="card p-5 md:p-6">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 id="udhaar-title" className="h-section inline">
                Udhaar
              </h2>
              {lang !== 'en' && (
                <span className="ml-2 text-sm text-ink-3" lang={lang}>
                  {bi.udhaar}
                </span>
              )}
            </div>
            <a href="#/customers" className="link-quiet shrink-0">
              All customers <ChevronRight size={16} aria-hidden />
            </a>
          </div>
          <p className="mt-2 text-sm text-ink-3">
            Today’s credit sales: <Amount paise={summary.creditSalesPaise} className="font-medium text-amber" />
          </p>
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {owing.slice(0, 5).map(({ c, bal }) => (
              <li key={c.id}>
                <a href={`#/customers/${c.id}`} className="row-link -mx-2 flex min-h-12 items-center justify-between gap-3 px-2 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{c.name}</span>
                    {c.note && <span className="block truncate text-xs text-ink-3">{c.note}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-full bg-amber-tint px-2 py-0.5 text-[0.7rem] font-medium text-amber" lang={lang}>
                      {bi.dueTag}
                    </span>
                    <Amount paise={bal} className="font-medium text-ink" />
                    <ChevronRight size={16} className="text-ink-3" aria-hidden />
                  </span>
                </a>
              </li>
            ))}
            {!owing.length && <li className="py-5 text-sm text-ink-3">No pending udhaar.</li>}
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
          <div>
            <h2 id="recent-title" className="h-section inline">
              Recent activity
            </h2>
            {lang !== 'en' && (
              <span className="ml-2 text-sm text-ink-3" lang={lang}>
                {bi.recent}
              </span>
            )}
          </div>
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
