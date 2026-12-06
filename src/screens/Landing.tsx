import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  CornerDownLeft,
  HandCoins,
  History,
  KeyRound,
  MessageCircleQuestion,
  Mic,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Split,
  Square,
  Store,
} from 'lucide-react';
import { Wordmark } from '../components/Wordmark';
import { createSeedData } from '../data/seed';
import { emptyContext, runText, type ExecState } from '../state/executor';
import type { Bill, BillItem, Lang, ResultTone } from '../types';
import { formatINR, formatQty, UNIT_LABEL } from '../utils/money';
import { getPack } from '../voice/languages';
import { listen, recognitionSupported, type ListenSession } from '../voice/recognition';

/**
 * The public landing page (first screen of onboarding). Every button keeps the test ids the
 * journeys rely on: setup-shop, try-demo, welcome-sign-in, back-to-shop. The "Try it" box runs
 * the real parser and executor on a throwaway copy of the sample shop — nothing is saved.
 */

export interface LandingProps {
  onboarded: boolean;
  hasOwnShop: boolean;
  accounts: boolean;
  signedIn: boolean;
  onDemo: () => void;
  onSetup: () => void;
  onSignIn: () => void;
}

const HERO_IMG = '/landing/shopkeeper.webp';
const COUNTER_IMG = '/landing/counter.webp';

// ------------------------------------------------------------------ helpers

/** Adds `is-in` to every `.lp-reveal` under the root as it scrolls into view. */
function useReveal() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const els = Array.from(root.current?.querySelectorAll<HTMLElement>('.lp-reveal') ?? []);
    if (typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return root;
}

function useScrolled(px = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > px);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [px]);
  return scrolled;
}

function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <div className={`lp-reveal ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function Wave({ bars = 5, className = '' }: { bars?: number; className?: string }) {
  return (
    <span className={`lp-wave inline-flex h-4 items-center gap-[3px] ${className}`} aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className="block h-full w-[3px] rounded-full bg-current" style={{ animationDelay: `${(i * 137) % 600}ms` }} />
      ))}
    </span>
  );
}

function Eyebrow({ children, tone = 'light' }: { children: ReactNode; tone?: 'light' | 'dark' }) {
  return (
    <p className={`text-[0.72rem] font-semibold tracking-[0.18em] uppercase ${tone === 'dark' ? 'text-emerald-tint/70' : 'text-emerald'}`}>{children}</p>
  );
}

const qty = (it: BillItem) => `${formatQty(it.qtyMilli)} ${UNIT_LABEL[it.unit]}`;

// ------------------------------------------------------------------ page

export function Landing(props: LandingProps) {
  const root = useReveal();
  const scrolled = useScrolled();

  return (
    <div ref={root} lang="en" className="relative min-h-dvh overflow-x-clip bg-ivory text-ink">
      <Header {...props} scrolled={scrolled} />
      <Hero {...props} />
      <PhraseMarquee />
      <HowItWorks />
      <TryIt />
      <Features />
      <Languages />
      <Principles />
      <FinalCta {...props} />
      <Footer />
    </div>
  );
}

// ------------------------------------------------------------------ header

function Header(props: LandingProps & { scrolled: boolean }) {
  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-[background-color,box-shadow,backdrop-filter] duration-300 ${
        props.scrolled ? 'bg-ivory/80 shadow-[0_1px_0_var(--color-line)] backdrop-blur-xl' : 'bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center gap-4 px-5 md:px-8">
        {props.onboarded ? (
          <a
            href="#/"
            data-testid="back-to-shop"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-paper/80 px-3.5 text-sm font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
          >
            <ArrowLeft size={16} aria-hidden /> Back to shop
          </a>
        ) : (
          <a href="#/welcome" aria-label="BillFlow home" className="shrink-0">
            <Wordmark />
          </a>
        )}
        <nav aria-label="Page sections" className="ml-6 hidden items-center gap-7 text-[0.93rem] text-ink-2 lg:flex">
          {[
            ['How it works', 'how'],
            ['Try it', 'try'],
            ['Features', 'features'],
            ['Languages', 'languages'],
          ].map(([label, id]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => {
                // Hash routing owns location.hash, so scroll instead of navigating.
                e.preventDefault();
                document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="transition-colors hover:text-ink"
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {props.accounts && !props.signedIn && (
            <button type="button" onClick={props.onSignIn} className="hidden min-h-10 rounded-full bg-paper/70 px-4 text-sm font-medium text-ink-2 backdrop-blur hover:bg-paper sm:inline-flex sm:items-center">
              Sign in
            </button>
          )}
          <button
            type="button"
            onClick={props.onDemo}
            data-testid="header-try-demo"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-medium text-paper transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            Try demo <ArrowRight size={15} aria-hidden />
          </button>
        </div>
      </div>
    </header>
  );
}

// ------------------------------------------------------------------ hero

function Hero(props: LandingProps) {
  return (
    <section className="relative isolate" aria-labelledby="hero-title">
      {/* Full-bleed photograph on wide screens; its warm left side carries the copy. */}
      <div className="absolute inset-0 -z-10 hidden md:block" aria-hidden>
        <img src={HERO_IMG} alt="" className="h-full w-full object-cover object-[72%_center] anim-fade" fetchPriority="high" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, var(--color-ivory) 0%, var(--color-ivory) 26%, rgb(246 242 233 / 0.82) 40%, rgb(246 242 233 / 0.15) 58%, transparent 70%)',
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ivory to-transparent" />
        <div className="lp-grain absolute inset-0" />
      </div>

      <div className="mx-auto max-w-7xl px-5 pt-28 pb-14 md:flex md:min-h-[min(100dvh,52rem)] md:items-center md:px-8 md:pt-32 md:pb-28">
        <div className="max-w-[37rem]">
          <div className="anim-rise inline-flex items-center gap-2.5 rounded-full border border-emerald/15 bg-paper/70 py-1.5 pr-4 pl-2 text-[0.82rem] text-ink-2 shadow-soft backdrop-blur">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald text-white">
              <Wave bars={3} className="h-2.5" />
            </span>
            Voice billing for Indian shops
            <span className="hidden text-ink-3 sm:inline">· हिंदी · English · తెలుగు</span>
          </div>

          <h1 id="hero-title" className="lp-display mt-7 text-[clamp(4rem,10.5vw,8.25rem)] text-ink">
            <span className="anim-rise block" style={{ animationDelay: '60ms' }}>
              Speak.
            </span>{' '}
            <span className="anim-rise block" style={{ animationDelay: '140ms' }}>
              Bill.
            </span>{' '}
            <span className="anim-rise block italic text-emerald" style={{ animationDelay: '220ms' }}>
              Done.
            </span>
          </h1>

          <p className="anim-rise mt-7 max-w-[32rem] text-[1.14rem] leading-relaxed text-ink-2" style={{ animationDelay: '320ms' }}>
            Say the bill the way you talk. BillFlow writes it down, adds it up, keeps the udhaar khata and answers{' '}
            <span className="font-serif text-[1.25rem] text-ink italic">“aaj kitna bika?”</span> — and nothing is saved until you say{' '}
            <span className="font-medium text-emerald">haan</span>.
          </p>

          <div className="anim-rise mt-9 flex flex-col gap-3 sm:flex-row sm:items-center" style={{ animationDelay: '420ms' }}>
            {!props.hasOwnShop && (
              <button
                type="button"
                onClick={props.onSetup}
                data-testid="setup-shop"
                className="group inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full bg-emerald px-7 text-[1.04rem] font-semibold text-white shadow-[0_10px_30px_-10px_rgb(30_106_81/0.7)] transition-all hover:bg-emerald-deep hover:shadow-[0_14px_34px_-10px_rgb(30_106_81/0.8)] active:scale-[0.98]"
              >
                <Store size={20} aria-hidden /> Set up my shop
                <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={props.onDemo}
              data-testid="try-demo"
              className={`inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full px-7 text-[1.04rem] font-semibold transition-all active:scale-[0.98] ${
                props.hasOwnShop
                  ? 'bg-emerald text-white shadow-[0_10px_30px_-10px_rgb(30_106_81/0.7)] hover:bg-emerald-deep'
                  : 'border border-line-strong bg-paper/80 text-ink backdrop-blur hover:border-ink-3'
              }`}
            >
              <Sparkles size={19} aria-hidden /> Try Demo
            </button>
          </div>
          {props.accounts && !props.signedIn && (
            <button
              type="button"
              onClick={props.onSignIn}
              data-testid="welcome-sign-in"
              className="anim-rise mt-4 text-[0.95rem] text-ink-2 underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-ink-3"
              style={{ animationDelay: '480ms' }}
            >
              I already have an account — sign in
            </button>
          )}
          <p className="anim-rise mt-3 text-sm text-ink-3" style={{ animationDelay: '520ms' }}>
            The demo is a sample shop with a guided walkthrough, kept apart from your own books.
          </p>

          <ul className="anim-rise mt-10 flex flex-wrap gap-x-6 gap-y-2.5 text-[0.9rem] text-ink-2" style={{ animationDelay: '600ms' }}>
            {['Installs like an app', 'Books stay on your phone', 'Voice or touch, your choice'].map((t) => (
              <li key={t} className="inline-flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-tint text-emerald">
                  <Check size={13} strokeWidth={3} aria-hidden />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Floating product moments over the photograph. */}
      <div className="pointer-events-none absolute inset-0 hidden md:block" aria-hidden>
        <div className="lp-float absolute top-[19%] right-[27%] hidden xl:block">
          <div className="anim-rise w-[19rem] rounded-[1.4rem] border border-white/60 bg-paper/85 p-4 shadow-[0_24px_60px_-24px_rgb(29_27_24/0.45)] backdrop-blur-xl" style={{ animationDelay: '700ms' }}>
            <div className="flex items-center gap-2 text-[0.72rem] font-semibold tracking-[0.12em] text-emerald uppercase">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald" />
              </span>
              Listening · हिंदी
              <Wave className="ml-auto text-emerald" />
            </div>
            <p className="mt-2.5 font-serif text-[1.45rem] leading-snug text-ink">“Daal 2 kilo 180, chawal 5 kilo 300…”</p>
          </div>
        </div>

        <div className="lp-float absolute right-[3%] bottom-[9%] hidden lg:block" style={{ animationDelay: '-3s' }}>
          <div className="anim-rise w-[17.5rem] rounded-[1.4rem] border border-white/60 bg-paper/90 p-5 shadow-[0_30px_70px_-28px_rgb(29_27_24/0.5)] backdrop-blur-xl" style={{ animationDelay: '900ms' }}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-ink">Bill #12</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-tint px-2 py-0.5 text-xs font-semibold text-emerald">
                <Check size={12} strokeWidth={3} /> Saved
              </span>
            </div>
            <div className="num mt-3 space-y-1.5 text-[0.92rem]">
              <div className="flex justify-between text-ink-2">
                <span>Daal · 2 kg</span>
                <span>₹180</span>
              </div>
              <div className="flex justify-between text-ink-2">
                <span>Chawal · 5 kg</span>
                <span>₹300</span>
              </div>
            </div>
            <div className="mt-3 flex items-end justify-between border-t border-dashed border-line-strong pt-3">
              <span className="text-xs text-ink-3">Cash ₹100 + Udhaar ₹380</span>
              <span className="num text-[1.6rem] leading-none text-ink">₹480</span>
            </div>
          </div>
        </div>
      </div>

      {/* Phones: the photograph as its own card under the copy. */}
      <div className="px-5 pb-6 md:hidden">
        <div className="relative overflow-hidden rounded-[1.75rem] shadow-[0_30px_60px_-30px_rgb(29_27_24/0.5)]">
          <img src={HERO_IMG} alt="A shopkeeper speaking a bill into his phone at his kirana counter" className="aspect-[4/3.2] w-full object-cover object-[80%_center]" />
          <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/60 bg-paper/90 px-4 py-3 backdrop-blur-xl">
            <div className="flex items-center gap-2 text-[0.68rem] font-semibold tracking-[0.12em] text-emerald uppercase">
              <Wave bars={4} className="h-3 text-emerald" /> Listening · हिंदी
            </div>
            <p className="mt-1 font-serif text-[1.15rem] leading-snug text-ink">“Daal 2 kilo 180, chawal 5 kilo 300”</p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ marquee

const PHRASES: { text: string; lang: string; code: Lang }[] = [
  { text: 'Daal 2 kilo 180', lang: 'हिंदी', code: 'hi' },
  { text: 'How much does Ramesh owe?', lang: 'English', code: 'en' },
  { text: 'రమేష్ ఎంత బాకీ?', lang: 'తెలుగు', code: 'te' },
  { text: '100 cash mila, baaki khate mein', lang: 'हिंदी', code: 'hi' },
  { text: "Today's sales", lang: 'English', code: 'en' },
  { text: 'పప్పు 2 కిలో 180', lang: 'తెలుగు', code: 'te' },
  { text: 'Cheeni hata do', lang: 'हिंदी', code: 'hi' },
  { text: 'Ramesh paid 200', lang: 'English', code: 'en' },
  { text: 'ఈరోజు UPI ఎంత వచ్చింది?', lang: 'తెలుగు', code: 'te' },
  { text: 'Aaj UPI mein kitna aaya?', lang: 'हिंदी', code: 'hi' },
];

function PhraseMarquee() {
  const row = [...PHRASES, ...PHRASES];
  return (
    <section aria-label="Things you can say" className="lp-marquee-wrap relative overflow-hidden border-y border-line bg-paper py-5">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-paper to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-paper to-transparent" />
      <ul className="lp-marquee flex w-max gap-3">
        {row.map((p, i) => (
          <li key={i} aria-hidden={i >= PHRASES.length} className="flex shrink-0 items-center gap-3 rounded-full border border-line bg-ivory py-2 pr-5 pl-2">
            <span className="rounded-full bg-paper px-2.5 py-0.5 text-[0.7rem] font-semibold text-ink-3" lang={p.code}>
              {p.lang}
            </span>
            <span className="font-serif text-[1.2rem] whitespace-nowrap text-ink" lang={p.code}>
              “{p.text}”
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ how it works

function HowItWorks() {
  const steps: { n: string; title: string; body: string; visual: ReactNode }[] = [
    {
      n: '01',
      title: 'Say it the way you talk',
      body: 'Mix Hindi and English, say kilo or kg, give the price or leave it out. Items your shop sells are matched for you.',
      visual: (
        <div className="rounded-2xl bg-ink p-4 text-paper">
          <div className="flex items-center gap-2 text-[0.7rem] font-semibold tracking-[0.14em] text-emerald-tint/80 uppercase">
            <Mic size={13} /> You say
            <Wave bars={4} className="ml-auto h-3 text-emerald-tint/80" />
          </div>
          <p className="mt-2 font-serif text-[1.3rem] leading-snug">“Tel 1 litre 140, cheeni ek kilo”</p>
        </div>
      ),
    },
    {
      n: '02',
      title: 'See the bill, fix it by voice',
      body: '“Cheeni hata do.” “Chawal 6 kilo kar do.” “Das rupaye kam karo.” Every change shows up at once — or just tap.',
      visual: (
        <div className="num space-y-2 rounded-2xl border border-line bg-paper p-4 text-[0.92rem]">
          <div className="flex justify-between">
            <span className="text-ink-2">Tel · 1 L</span>
            <span>₹140</span>
          </div>
          <div className="flex justify-between text-ink-3 line-through decoration-danger/60">
            <span>Cheeni · 1 kg</span>
            <span>₹45</span>
          </div>
          <div className="flex justify-between border-t border-line pt-2 font-semibold">
            <span>Total</span>
            <span>₹140</span>
          </div>
        </div>
      ),
    },
    {
      n: '03',
      title: 'Say haan. It’s saved.',
      body: 'Cash, UPI, udhaar on a customer’s khata, or part of each. A receipt is ready to share — and the books add up to the paisa.',
      visual: (
        <div className="flex flex-wrap gap-2">
          {['Cash', 'UPI', 'Udhaar · Ramesh', '₹100 cash + rest udhaar'].map((t, i) => (
            <span
              key={t}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${i === 3 ? 'bg-emerald text-white' : 'border border-line bg-paper text-ink-2'}`}
            >
              {t}
            </span>
          ))}
        </div>
      ),
    },
  ];
  return (
    <section id="how" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-24 md:px-8 md:py-32">
      <Reveal>
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-4 max-w-3xl text-[clamp(2.4rem,5vw,4rem)] leading-[1.02] text-ink">
          A bill in one breath. <span className="text-ink-3 italic">No typing, no menus.</span>
        </h2>
      </Reveal>
      <ol className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.n}>
            <Reveal delay={i * 120} className="flex h-full flex-col rounded-[1.75rem] border border-line bg-paper/60 p-7 transition-colors hover:bg-paper">
              <span className="font-serif text-[3.4rem] leading-none text-emerald/25">{s.n}</span>
              <h3 className="mt-5 text-[1.75rem] leading-tight text-ink">{s.title}</h3>
              <p className="mt-3 flex-1 text-ink-2">{s.body}</p>
              <div className="mt-7">{s.visual}</div>
            </Reveal>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------------ try it (real engine)

const TRY_LANGS: { code: 'hi' | 'en' | 'te'; label: string }[] = [
  { code: 'hi', label: 'हिंदी' },
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
];

const TRY_SCRIPTS: Record<'hi' | 'en' | 'te', string[]> = {
  hi: ['Daal 2 kilo 180, chawal 5 kilo 300', 'Cheeni 1 kilo 45', 'Cheeni hata do', '100 cash mila, baaki Ramesh ke khate mein', 'Haan', 'Ramesh ka kitna baaki hai?'],
  en: ['Rice 5 kg 300, oil 1 litre 140', 'Sugar 1 kg 45', 'Remove sugar', '100 paid in cash, rest on Ramesh account', 'Yes', 'How much does Ramesh owe?'],
  te: ['పప్పు 2 కిలో 180', 'బియ్యం 5 కిలో 300', '100 నగదు ఇచ్చారు, మిగతా రమేష్ ఖాతాలో', 'అవును', 'రమేష్ ఎంత బాకీ?'],
};

interface Turn {
  you: string;
  reply: string;
  tone: ResultTone;
}

function sandbox(lang: Lang): ExecState {
  const seed = createSeedData(Date.now());
  return { data: { ...seed, settings: { ...seed.settings, lang, speak: false, onboarded: true } }, ctx: emptyContext() };
}

function TryIt() {
  const [lang, setLang] = useState<'hi' | 'en' | 'te'>('hi');
  const [state, setState] = useState<ExecState>(() => sandbox('hi'));
  const [turns, setTurns] = useState<Turn[]>([]);
  const [saved, setSaved] = useState<Bill | null>(null);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const session = useRef<ListenSession | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const micOk = recognitionSupported();

  useEffect(() => () => session.current?.abort(), []);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [turns]);

  const reset = (l = lang) => {
    session.current?.abort();
    setState(sandbox(l));
    setTurns([]);
    setSaved(null);
    setInput('');
  };

  const run = (text: string) => {
    const t = text.trim();
    if (!t) return;
    const out = runText(state, t);
    setState({ data: out.data, ctx: out.ctx });
    setTurns((ts) => [...ts.slice(-7), { you: t, reply: out.result.message, tone: out.result.tone }]);
    const billId = out.result.receiptBillId;
    if (billId) setSaved(out.data.bills.find((b) => b.id === billId) ?? null);
    else if (out.data.draft.items.length) setSaved(null);
    setInput('');
  };

  const toggleMic = () => {
    if (listening) return session.current?.stop();
    setMicNote(null);
    setListening(true);
    session.current = listen(getPack(lang).speechLocale, {
      onInterim: (t) => setInput(t),
      onFinal: (t) => run(t),
      onError: (code) => {
        setListening(false);
        if (code === 'not-allowed') setMicNote('Microphone is blocked — type instead.');
        else if (code === 'network') setMicNote('Voice needs internet in this browser — type instead.');
        else if (code !== 'aborted' && code !== 'no-speech') setMicNote('Didn’t catch that. Try again or type.');
      },
      onEnd: () => {
        setListening(false);
        session.current = null;
      },
    });
  };

  const draft = state.data.draft;
  const items = draft.items.length ? draft.items : (saved?.items ?? []);
  const subtotal = items.reduce((s, it) => s + it.totalPaise, 0);
  const discount = draft.items.length ? draft.discountPaise : (saved?.discountPaise ?? 0);
  const total = saved && !draft.items.length ? saved.totalPaise : subtotal - discount;
  const nameOf = (id: string | null) => state.data.customers.find((c) => c.id === id)?.name;
  const used = new Set(turns.map((t) => t.you));

  return (
    <section id="try" className="scroll-mt-20 bg-sand/60 py-24 md:py-32" aria-labelledby="try-title">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <Reveal>
            <Eyebrow>Try it right here</Eyebrow>
            <h2 id="try-title" className="mt-4 text-[clamp(2.4rem,5vw,3.9rem)] leading-[1.02] text-ink">
              This is the real engine. <span className="text-emerald italic">Talk to it.</span>
            </h2>
            <p className="mt-5 max-w-md text-[1.05rem] text-ink-2">
              Tap the lines in order, type your own, or use the mic. It runs on a sample shop inside this page — nothing is saved anywhere.
            </p>

            <div className="mt-8 inline-flex rounded-full border border-line bg-paper p-1" role="tablist" aria-label="Language">
              {TRY_LANGS.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  role="tab"
                  aria-selected={lang === l.code}
                  onClick={() => {
                    setLang(l.code);
                    reset(l.code);
                  }}
                  lang={l.code}
                  className={`min-h-10 rounded-full px-5 text-[0.95rem] font-medium transition-colors ${lang === l.code ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'}`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <ol className="mt-6 space-y-2">
              {TRY_SCRIPTS[lang].map((s, i) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => run(s)}
                    lang={lang}
                    className={`group flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all ${
                      used.has(s) ? 'border-emerald/30 bg-emerald-wash text-ink-3' : 'border-line bg-paper text-ink hover:-translate-y-0.5 hover:border-line-strong hover:shadow-soft'
                    }`}
                  >
                    <span className={`num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${used.has(s) ? 'bg-emerald text-white' : 'bg-sand text-ink-2'}`}>
                      {used.has(s) ? <Check size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="font-serif text-[1.15rem] leading-snug">“{s}”</span>
                    <CornerDownLeft size={15} className="ml-auto shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                  </button>
                </li>
              ))}
            </ol>
          </Reveal>

          <Reveal delay={120}>
            <div className="overflow-hidden rounded-[2rem] border border-line bg-paper shadow-[0_40px_80px_-40px_rgb(29_27_24/0.35)]">
              <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
                <span className="hidden gap-1.5 sm:flex" aria-hidden>
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                </span>
                <span className="min-w-0 truncate text-sm font-medium text-ink-2">{state.data.settings.shopName}</span>
                <span className="shrink-0 rounded-full bg-amber-tint px-2 py-0.5 text-[0.7rem] font-semibold whitespace-nowrap text-amber">Sample shop</span>
                <button type="button" onClick={() => reset()} className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-ink-3 hover:bg-sand hover:text-ink">
                  <RotateCcw size={14} aria-hidden /> Reset
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[1fr_0.9fr]">
                {/* Conversation */}
                <div className="flex min-h-[20rem] flex-col border-line md:min-h-[25rem] md:border-r">
                  <div ref={log} className="max-h-[22rem] flex-1 space-y-3 overflow-y-auto p-5 md:max-h-[25rem]" aria-live="polite" data-testid="try-log">
                    {turns.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-tint text-emerald">
                          <Mic size={24} aria-hidden />
                        </span>
                        <p className="mt-4 max-w-[15rem] text-sm text-ink-3">Tap line 1 on the left to start a bill, or say anything a customer would buy.</p>
                      </div>
                    ) : (
                      turns.map((t, i) => (
                        <div key={i} className="anim-rise space-y-2">
                          <div className="flex justify-end">
                            <p className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[0.95rem] text-paper" lang={lang}>
                              {t.you}
                            </p>
                          </div>
                          <div className="flex">
                            <p
                              className={`max-w-[90%] rounded-2xl rounded-bl-md px-4 py-2.5 text-[0.95rem] ${
                                t.tone === 'success'
                                  ? 'bg-emerald-tint text-emerald-deep'
                                  : t.tone === 'question'
                                    ? 'bg-amber-tint text-ink'
                                    : t.tone === 'error' || t.tone === 'warning'
                                      ? 'bg-danger-tint text-ink'
                                      : 'bg-sand text-ink'
                              }`}
                              lang={lang}
                            >
                              {t.reply}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    className="flex items-center gap-2 border-t border-line p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(input);
                    }}
                  >
                    {micOk && (
                      <button
                        type="button"
                        onClick={toggleMic}
                        aria-pressed={listening}
                        aria-label={listening ? 'Stop listening' : 'Speak'}
                        className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${listening ? 'anim-pulse bg-emerald text-white' : 'bg-emerald-tint text-emerald hover:bg-emerald hover:text-white'}`}
                      >
                        {listening ? <Square size={15} aria-hidden /> : <Mic size={19} aria-hidden />}
                      </button>
                    )}
                    <input
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={listening ? 'Listening…' : 'Type what you’d say…'}
                      aria-label="Command"
                      lang={lang}
                      className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-ivory px-4 text-[0.95rem] focus:border-emerald focus:outline-none"
                      data-testid="try-input"
                    />
                    <button type="submit" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-paper disabled:opacity-30" disabled={!input.trim()} aria-label="Send">
                      <ArrowRight size={18} aria-hidden />
                    </button>
                  </form>
                  {micNote && <p className="px-4 pb-3 text-xs text-ink-3">{micNote}</p>}
                </div>

                {/* Live bill */}
                <div className="bg-ivory/60 p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-[0.72rem] font-semibold tracking-[0.14em] text-ink-3 uppercase">{saved && !draft.items.length ? `Bill #${saved.number}` : 'Current bill'}</p>
                    {saved && !draft.items.length && (
                      <span className="anim-rise inline-flex items-center gap-1 rounded-full bg-emerald px-2.5 py-0.5 text-xs font-semibold text-white">
                        <Check size={12} strokeWidth={3} aria-hidden /> Saved
                      </span>
                    )}
                  </div>
                  <div className="relative mt-3 rounded-2xl border border-line bg-paper p-4" data-testid="try-bill">
                    {items.length === 0 ? (
                      <p className="py-10 text-center text-sm text-ink-3">Items you say appear here.</p>
                    ) : (
                      <>
                        <ul className="num space-y-2 text-[0.93rem]">
                          {items.map((it) => (
                            <li key={it.id} className="anim-rise flex items-baseline justify-between gap-3">
                              <span className="min-w-0 truncate text-ink">
                                {it.name} <span className="text-ink-3">· {qty(it)}</span>
                              </span>
                              <span className="shrink-0 text-ink">{formatINR(it.totalPaise)}</span>
                            </li>
                          ))}
                        </ul>
                        {discount > 0 && (
                          <div className="num mt-2 flex justify-between text-sm text-ink-3">
                            <span>Discount</span>
                            <span>−{formatINR(discount)}</span>
                          </div>
                        )}
                        <div className="mt-3 flex items-end justify-between border-t border-dashed border-line-strong pt-3">
                          <span className="text-sm text-ink-3">Total</span>
                          <span className="num text-[2rem] leading-none text-ink" data-testid="try-total">
                            {formatINR(total)}
                          </span>
                        </div>
                        {saved && !draft.items.length && (
                          <div className="num mt-3 space-y-1 rounded-xl bg-emerald-wash p-3 text-sm text-ink-2">
                            {saved.split ? (
                              <>
                                {saved.split.cashPaise > 0 && <p>Cash {formatINR(saved.split.cashPaise)}</p>}
                                {saved.split.upiPaise > 0 && <p>UPI {formatINR(saved.split.upiPaise)}</p>}
                                {saved.split.creditPaise > 0 && (
                                  <p>
                                    Udhaar {formatINR(saved.split.creditPaise)} · {nameOf(saved.customerId)}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p>
                                {saved.method === 'credit' ? `Udhaar · ${nameOf(saved.customerId) ?? ''}` : saved.method === 'upi' ? 'Paid by UPI' : 'Paid in cash'}
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  {state.ctx.pending && (
                    <p className="anim-fade mt-3 rounded-xl border border-amber/20 bg-amber-tint px-3 py-2 text-sm text-ink">Waiting for your yes — nothing saves without it.</p>
                  )}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ features

function Feature({ icon, title, body, className = '', children, delay = 0 }: { icon: ReactNode; title: string; body: string; className?: string; children?: ReactNode; delay?: number }) {
  return (
    <Reveal delay={delay} className={`group relative flex flex-col overflow-hidden rounded-[1.75rem] border border-line bg-paper p-7 transition-shadow hover:shadow-soft ${className}`}>
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-tint text-emerald transition-transform group-hover:scale-105">{icon}</span>
      <h3 className="mt-5 text-[1.6rem] leading-tight text-ink">{title}</h3>
      <p className="mt-2 text-ink-2">{body}</p>
      {children && <div className="mt-6 flex-1">{children}</div>}
    </Reveal>
  );
}

function Features() {
  return (
    <section id="features" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-24 md:px-8 md:py-32">
      <Reveal>
        <Eyebrow>Everything the counter needs</Eyebrow>
        <h2 className="mt-4 max-w-3xl text-[clamp(2.4rem,5vw,4rem)] leading-[1.02] text-ink">
          Built for the way a kirana <span className="italic">actually</span> runs.
        </h2>
      </Reveal>

      <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-6">
        <Feature
          className="lg:col-span-4"
          icon={<HandCoins size={21} aria-hidden />}
          title="The udhaar khata, kept for you"
          body="Every credit bill and repayment lands on the right customer. Ask “Ramesh ka kitna baaki hai?” and hear the answer."
        >
          <div className="num divide-y divide-line rounded-2xl border border-line bg-ivory/70 text-[0.93rem]">
            {[
              ['Ramesh Kumar', 'Bill #9 · udhaar', '+ ₹380', 'text-amber'],
              ['Ramesh Kumar', 'Paid back', '− ₹200', 'text-emerald'],
              ['Sunita Devi', 'Bill #11 · udhaar', '+ ₹185', 'text-amber'],
            ].map(([n, what, amt, tone], i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand text-xs font-semibold text-ink-2">{n[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink">{n}</span>
                  <span className="block text-xs text-ink-3">{what}</span>
                </span>
                <span className={`font-semibold ${tone}`}>{amt}</span>
              </div>
            ))}
          </div>
        </Feature>

        <Feature
          className="lg:col-span-2"
          delay={100}
          icon={<Split size={21} aria-hidden />}
          title="Part cash, rest udhaar"
          body="“100 cash mila, baaki khate mein.” Split any bill across cash, UPI and credit."
        >
          <div className="num flex items-center justify-center gap-2 rounded-2xl bg-ink px-3 py-5 text-paper">
            <span className="text-center">
              <span className="block text-[1.4rem] leading-none">₹100</span>
              <span className="text-[0.68rem] tracking-wider text-paper/60 uppercase">cash</span>
            </span>
            <span className="text-paper/40">+</span>
            <span className="text-center">
              <span className="block text-[1.4rem] leading-none text-amber-tint">₹380</span>
              <span className="text-[0.68rem] tracking-wider text-paper/60 uppercase">udhaar</span>
            </span>
            <span className="text-paper/40">=</span>
            <span className="block text-[1.4rem] leading-none">₹480</span>
          </div>
        </Feature>

        <Feature
          className="lg:col-span-2"
          icon={<MessageCircleQuestion size={21} aria-hidden />}
          title="Ask, don’t dig"
          body="“Aaj UPI mein kitna aaya?” “Is hafte kitna bika?” Today’s sales, UPI and udhaar — answered out loud."
        />
        <Feature
          className="lg:col-span-2"
          delay={100}
          icon={<BellRing size={21} aria-hidden />}
          title="Polite reminders"
          body="One sentence prepares a payment reminder in your language, ready to send from your own phone."
        />
        <Feature
          className="lg:col-span-2"
          delay={200}
          icon={<History size={21} aria-hidden />}
          title="Mistakes are reversed, never erased"
          body="Wrong customer? Move the bill. Every correction is a new entry with a reason, so the record stays honest."
        />

        <Feature
          className="lg:col-span-3"
          icon={<Smartphone size={21} aria-hidden />}
          title="On any phone, like an app"
          body="Add BillFlow to the home screen. It opens fast, keeps your books on the phone, and backs up to the cloud only if you sign in."
        />
        <Feature
          className="lg:col-span-3"
          delay={100}
          icon={<KeyRound size={21} aria-hidden />}
          title="An owner PIN for the counter"
          body="Lock the shop with a PIN so a helper can’t open the books. Back up to a file and restore in a tap."
        />
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ languages

function Languages() {
  // The replies are the real engine's answers on the sample shop, worked out when the page opens.
  const langs = useMemo(
    () =>
      [
        { code: 'hi' as Lang, native: 'हिंदी', english: 'Hindi & Hinglish', say: 'Ramesh ka kitna baaki hai?' },
        { code: 'en' as Lang, native: 'English', english: 'Indian English', say: 'How much does Ramesh owe?' },
        { code: 'te' as Lang, native: 'తెలుగు', english: 'Telugu', say: 'రమేష్ ఎంత బాకీ?' },
      ].map((l) => ({ ...l, reply: runText(sandbox(l.code), l.say).result.message })),
    [],
  );
  return (
    <section id="languages" className="relative isolate scroll-mt-20 overflow-hidden bg-emerald-deep py-24 text-paper md:py-32" aria-labelledby="lang-title">
      <div className="lp-grain absolute inset-0 -z-10 opacity-[0.12]" aria-hidden />
      <div className="absolute -top-40 -right-40 -z-10 h-[32rem] w-[32rem] rounded-full bg-emerald opacity-40 blur-3xl" aria-hidden />
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal>
          <Eyebrow tone="dark">Your language, your words</Eyebrow>
          <h2 id="lang-title" className="mt-4 max-w-3xl text-[clamp(2.4rem,5vw,4rem)] leading-[1.02]">
            It understands the counter, <span className="italic text-emerald-tint/80">not a textbook.</span>
          </h2>
          <p className="mt-5 max-w-xl text-[1.05rem] text-paper/70">Code-mixed speech is normal here, so it is normal for BillFlow. Replies come back in the language you choose — spoken, or on screen. These answers are live from the sample shop.</p>
        </Reveal>

        <div className="mt-16 grid grid-cols-1 gap-px overflow-hidden rounded-[2rem] bg-paper/10 md:grid-cols-3">
          {langs.map((l, i) => (
            <Reveal key={l.code} delay={i * 120} className="flex flex-col bg-emerald-deep p-8 md:p-10">
              <span className="lp-display text-[clamp(3.6rem,7vw,5.5rem)] leading-none" lang={l.code}>
                {l.native}
              </span>
              <span className="mt-3 text-sm tracking-wide text-paper/55">{l.english}</span>
              <div className="mt-10 space-y-2.5">
                <p className="w-fit max-w-full rounded-2xl rounded-bl-md bg-paper/10 px-4 py-2.5 text-[0.98rem]" lang={l.code}>
                  “{l.say}”
                </p>
                <p className="ml-auto w-fit max-w-full rounded-2xl rounded-br-md bg-paper px-4 py-2.5 text-[0.98rem] text-emerald-deep" lang={l.code}>
                  {l.reply}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
        <p className="mt-8 text-sm text-paper/55">
          Also available: <span lang="ta">தமிழ்</span> · <span lang="mr">मराठी</span> · <span lang="bn">বাংলা</span> — newer replies in these fall back to English for now.
        </p>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ principles

function Principles() {
  const items: { icon: ReactNode; title: string; body: string }[] = [
    { icon: <ShieldCheck size={20} aria-hidden />, title: 'Nothing saves without your yes.', body: 'The assistant proposes; you confirm. A question it isn’t sure about, it asks — it never guesses with your money.' },
    { icon: <History size={20} aria-hidden />, title: 'Nothing is ever erased.', body: 'Saved bills can’t be edited or deleted. A correction is a reversal with a reason, on the record for good.' },
    { icon: <HandCoins size={20} aria-hidden />, title: 'Every paisa adds up.', body: 'Money is kept in whole paise. A split must equal the bill total, checked on the phone and again in the database.' },
    { icon: <Smartphone size={20} aria-hidden />, title: 'Your shop, your phone.', body: 'Your books live on your device. Cloud backup is optional and private to your shop — other shops can never see it.' },
  ];
  return (
    <section className="mx-auto max-w-7xl px-5 py-24 md:px-8 md:py-32" aria-labelledby="principles-title">
      <div className="grid grid-cols-1 gap-14 lg:grid-cols-[0.8fr_1.2fr]">
        <Reveal className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>Trust, by design</Eyebrow>
          <h2 id="principles-title" className="mt-4 text-[clamp(2.4rem,5vw,4rem)] leading-[1.02] text-ink">
            Your books are <span className="italic text-emerald">sacred.</span> We built it that way.
          </h2>
        </Reveal>
        <ul className="divide-y divide-line border-y border-line">
          {items.map((it, i) => (
            <li key={it.title}>
              <Reveal delay={i * 80} className="flex gap-5 py-8">
                <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-emerald">{it.icon}</span>
                <div>
                  <h3 className="text-[1.75rem] leading-tight text-ink">{it.title}</h3>
                  <p className="mt-2 max-w-xl text-ink-2">{it.body}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ final CTA + footer

function FinalCta(props: LandingProps) {
  return (
    <section className="px-3 pb-3 md:px-5 md:pb-5" aria-labelledby="cta-title">
      <div className="relative isolate overflow-hidden rounded-[2rem] bg-ink px-6 py-20 text-paper md:rounded-[2.5rem] md:px-16 md:py-28">
        <img src={COUNTER_IMG} alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full object-cover object-[78%_center]" loading="lazy" />
        {/* The photo is dark on the left already; phones get a stronger wash so the copy stays readable. */}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/80 to-ink/40 md:hidden" aria-hidden />
        <div
          className="absolute inset-0 -z-10 hidden md:block"
          aria-hidden
          style={{ background: 'linear-gradient(90deg, rgb(29 27 24 / 0.92) 0%, rgb(29 27 24 / 0.7) 38%, rgb(29 27 24 / 0.1) 62%, transparent 75%)' }}
        />
        <Reveal className="max-w-2xl">
          <h2 id="cta-title" className="lp-display text-[clamp(3rem,7vw,6rem)]">
            Your next bill is <span className="italic text-emerald-tint">one sentence</span> away.
          </h2>
          <p className="mt-6 max-w-lg text-[1.08rem] text-paper/70">Set up your shop in two minutes, or walk through the sample shop first.</p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            {!props.hasOwnShop && (
              <button
                type="button"
                onClick={props.onSetup}
                data-testid="cta-setup"
                className="inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full bg-paper px-7 text-[1.04rem] font-semibold text-ink transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <Store size={20} aria-hidden /> Set up my shop
              </button>
            )}
            <button
              type="button"
              onClick={props.onDemo}
              data-testid="cta-demo"
              className="inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full border border-paper/25 px-7 text-[1.04rem] font-semibold text-paper transition-colors hover:bg-paper/10"
            >
              <Sparkles size={19} aria-hidden /> Try Demo
            </button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-12 text-sm text-ink-3 md:flex-row md:items-center md:justify-between md:px-8">
      <div className="flex items-center gap-4">
        <Wordmark />
        <span className="hidden h-5 w-px bg-line md:block" />
        <span>Made for India’s neighbourhood shops.</span>
      </div>
      <p>Bills, udhaar and today’s sales — by voice or by touch.</p>
    </footer>
  );
}
