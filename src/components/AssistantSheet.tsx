import { useEffect, useRef, useState, type FormEvent } from 'react';
import { businessOf } from '../domain/business';
import { profileOf } from '../data/businesses';
import { ArrowRight, Hand, Keyboard, Loader2, Mic, MicOff, RotateCcw, SendHorizontal, Sparkles, Volume2, X } from 'lucide-react';
import { closeAssistant, markDemoStep, useStore, type Exchange } from '../state/store';
import { cancelVoice, replay, startListening, stopListening, submitTyped } from '../state/voiceController';
import { getPack } from '../voice/languages';
import { LISTENING_COPY } from '../voice/languages/listening';
import type { Lang } from '../types';
import { MicButton } from './MicButton';
import { PendingPanel } from './PendingPanel';
import { Sheet } from './ui';

const TONE_STYLE: Record<string, string> = {
  success: 'border-emerald/25 bg-emerald-wash',
  info: 'border-line bg-paper',
  question: 'border-amber/35 bg-amber-tint/50',
  warning: 'border-amber/35 bg-amber-tint/50',
  error: 'border-danger/25 bg-danger-tint/60',
};

const SOURCE_ICON = { voice: Mic, text: Keyboard, demo: Sparkles, manual: Hand } as const;

const SOURCE_LABEL: Record<string, string> = {
  voice: 'You said',
  text: 'You typed · text input',
  demo: 'Demo command · text simulation',
  manual: 'You tapped',
};

/** Animated bars while the assistant is talking (static under reduced motion). */
function SpeakingBars() {
  return (
    <span className="inline-flex h-4 items-end gap-[3px]" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="w-[3px] rounded-full bg-emerald" style={{ height: '100%', animation: `bf-bar 0.9s ${i * 0.12}s ease-in-out infinite alternate` }} />
      ))}
    </span>
  );
}

/** The assistant's mark beside its replies: the BillFlow voice wave. */
function AssistantMark() {
  return (
    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald text-white" aria-hidden>
      <svg width="15" height="15" viewBox="0 0 24 24">
        <rect x="2" y="9" width="3" height="6" rx="1.5" fill="currentColor" />
        <rect x="7" y="5" width="3" height="14" rx="1.5" fill="currentColor" />
        <rect x="12" y="2" width="3" height="20" rx="1.5" fill="currentColor" />
        <rect x="17" y="7" width="3" height="10" rx="1.5" fill="currentColor" />
      </svg>
    </span>
  );
}

/**
 * How the latest turn was handled, from what actually happened: who understood it (BillFlow's own
 * parser, or the local AI whose answer was checked before use), how long it took, and what it did
 * to the books. Shown so anyone watching can see the engine, not just the reply.
 */
function TurnTrace({ ex, waiting }: { ex: Exchange; waiting: boolean }) {
  if (ex.source === 'manual' || !ex.via) return null;
  const who = ex.via === 'llm' ? 'Local AI, answer checked' : ex.via === 'basic' ? 'Own parser (local AI unavailable)' : 'Own parser';
  const time = ex.ms === undefined ? '' : ex.ms < 1000 ? `${ex.ms} ms` : `${(ex.ms / 1000).toFixed(1)} s`;
  const books = ex.result.mutated ? 'Books updated' : waiting ? 'Waiting for your yes: nothing saved' : 'Books unchanged';
  return (
    <p className="mt-1 px-1 text-[0.72rem] text-ink-3" data-testid="turn-trace">
      {[who, time, books].filter(Boolean).join(' · ')}
    </p>
  );
}

function ExchangeView({ ex, latest, speaking }: { ex: Exchange; latest: boolean; speaking: boolean }) {
  const waiting = useStore((s) => Boolean(s.ctx.pending));
  const Icon = SOURCE_ICON[ex.source as keyof typeof SOURCE_ICON] ?? Keyboard;
  return (
    <li className={`min-w-0 ${latest ? 'anim-rise' : 'opacity-60'}`}>
      {ex.heard && (
        <div className="mb-2.5 flex flex-col items-end pl-10">
          <span className="mb-1 inline-flex items-center gap-1 text-[0.72rem] text-ink-3">
            <Icon size={12} aria-hidden /> {SOURCE_LABEL[ex.source]}
          </span>
          <p className="max-w-full rounded-[1.25rem] rounded-br-md bg-ink px-4 py-2.5 text-[1rem] break-words text-paper" lang="und">
            {ex.heard}
          </p>
        </div>
      )}
      <div className="flex items-start gap-2">
        <AssistantMark />
        <div className="min-w-0 flex-1">
          <p
            className={`rounded-[1.25rem] rounded-tl-md border px-4 py-3 text-[1.04rem] leading-relaxed break-words text-ink ${TONE_STYLE[ex.result.tone]}`}
            data-testid={latest ? 'assistant-response' : undefined}
          >
            {ex.result.message}
          </p>
          {latest && <TurnTrace ex={ex} waiting={waiting} />}
          {latest && (
            <div className="mt-1 flex items-center gap-2">
              {speaking ? (
                <span className="inline-flex min-h-9 items-center gap-2 px-1 text-sm text-emerald">
                  <SpeakingBars /> Speaking…
                </span>
              ) : (
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-sm text-ink-3 hover:bg-sand hover:text-ink"
                  onClick={() => void replay(ex.result.message)}
                >
                  <Volume2 size={15} aria-hidden /> Hear again
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** While the microphone is open: the words as they arrive, with clear Cancel and Done. */
function ListeningCard({ interim, label, lang }: { interim: string; label: string; lang: Lang }) {
  return (
    <div className="anim-rise relative mt-4 overflow-hidden rounded-[1.5rem] bg-emerald-deep px-5 pt-5 pb-4 text-paper" aria-live="polite">
      <p className="relative flex items-center gap-2 text-[0.7rem] font-semibold tracking-[0.16em] text-emerald-tint/80 uppercase">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-tint opacity-70" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-tint" />
        </span>
        {label}
        <span className="lp-wave ml-auto inline-flex h-4 items-center gap-[3px]" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="block h-full w-[3px] rounded-full bg-emerald-tint/80" style={{ animationDelay: `${(i * 137) % 600}ms` }} />
          ))}
        </span>
      </p>
      <p className="relative mt-3 min-h-[3.4rem] font-serif text-[1.65rem] leading-snug break-words italic" lang={lang} data-testid="interim">
        {interim || LISTENING_COPY[lang].speakNow}
      </p>
      <div className="relative mt-4 grid grid-cols-[auto_1fr] gap-2">
        <button
          type="button"
          onClick={cancelVoice}
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full border border-paper/25 px-4 text-[0.95rem] text-paper/85 hover:bg-paper/10"
        >
          <X size={17} aria-hidden /> Cancel
        </button>
        <button
          type="button"
          onClick={stopListening}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-paper px-4 text-[0.98rem] font-semibold text-emerald-deep active:scale-[0.98]"
        >
          Done speaking
        </button>
      </div>
    </div>
  );
}

/**
 * The conversation surface: live transcript while listening, responses,
 * pending confirmations, and an always-available typed fallback.
 */
export function AssistantSheet() {
  const open = useStore((s) => s.assistantOpen);
  const typing = useStore((s) => s.assistantTyping);
  const voice = useStore((s) => s.voice);
  const exchanges = useStore((s) => s.exchanges);
  const lang = useStore((s) => s.data.settings.lang);
  const pack = getPack(lang);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recent = exchanges.slice(-4);
  const demoMode = useStore((s) => s.data.settings.demoMode);
  const profile = useStore((s) => profileOf(businessOf(s.data.settings.category)));
  const DEMO_STEPS = profile.demoSteps;
  const EXAMPLES = profile.examples;
  const demoDone = useStore((s) => s.demoProgress);
  const nextDemo = demoMode ? DEMO_STEPS.findIndex((_, i) => !demoDone.includes(i)) : -1;
  const runNextDemo = () => {
    markDemoStep(nextDemo);
    submitTyped(DEMO_STEPS[nextDemo].text, 'demo');
  };

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' });
  }, [exchanges.length, voice.status, voice.interim]);

  const close = () => {
    if (voice.status === 'listening' || voice.status === 'transcribing' || voice.status === 'processing') cancelVoice();
    closeAssistant();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    submitTyped(text, 'text');
    setText('');
  };

  const listening = voice.status === 'listening';
  const processing = voice.status === 'processing' || voice.status === 'transcribing';
  const processingLabel = voice.status === 'transcribing' ? LISTENING_COPY[lang].transcribing : LISTENING_COPY[lang].working;
  const title = listening ? pack.ui.listening : 'Assistant';

  return (
    <Sheet
      open={open}
      onClose={close}
      title={title}
      eyebrow={`Voice · ${pack.label}`}
      testId="assistant"
      initialFocus={typing ? input : undefined}
      footer={
        <form onSubmit={submit} className="flex items-center gap-2">
          <label htmlFor="command-input" className="sr-only">
            Type a command (text input, not the microphone)
          </label>
          <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full border border-line-strong bg-ivory py-1 pr-1 pl-4 transition-shadow focus-within:border-emerald focus-within:shadow-[0_0_0_3px_var(--color-emerald-tint)]">
            <input
              ref={input}
              id="command-input"
              data-testid="command-input"
              className="min-h-10 min-w-0 flex-1 bg-transparent text-[1rem] text-ink placeholder:text-ink-3 focus:outline-none"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Type: ${EXAMPLES[lang][0]}`}
              autoComplete="off"
              enterKeyHint="send"
            />
            <button
              type="submit"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-paper transition-opacity disabled:opacity-25"
              aria-label="Send typed command"
              disabled={!text.trim()}
            >
              <SendHorizontal size={18} aria-hidden />
            </button>
          </div>
          <MicButton size="pill" />
        </form>
      }
    >
      {voice.error && !listening && (
        <div className="mb-4 rounded-[1.25rem] border border-amber/35 bg-amber-tint/60 p-4" role="alert">
          <p className="flex gap-2 text-ink">
            <MicOff size={20} className="mt-0.5 shrink-0 text-amber" aria-hidden />
            {voice.error}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline min-h-10" onClick={() => startListening()}>
              <RotateCcw size={16} aria-hidden /> Try again
            </button>
            <button type="button" className="btn btn-quiet min-h-10" onClick={() => input.current?.focus()}>
              <Keyboard size={16} aria-hidden /> Type instead
            </button>
          </div>
        </div>
      )}

      {recent.length > 0 ? (
        <ol className="space-y-5 pt-1" aria-live="polite" aria-relevant="additions">
          {recent.map((ex, i) => (
            <ExchangeView key={ex.id} ex={ex} latest={i === recent.length - 1} speaking={voice.status === 'speaking'} />
          ))}
        </ol>
      ) : (
        !listening && !processing && (
          <div className="pt-1">
            <p className="text-ink-2">Speak or type a command — or say “help”. Try:</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES[lang].map((ex) => (
                <li key={ex} className="max-w-full">
                  <button type="button" className="chip max-w-full text-left" onClick={() => submitTyped(ex, 'text')}>
                    <span className="truncate">“{ex}”</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {listening && <ListeningCard interim={voice.interim} lang={lang} label={`${pack.ui.listening.replace(/[.…]+$/, '')} · ${pack.label}`} />}

      {processing && (
        <div className="anim-rise mt-4" aria-live="polite" data-testid="speech-processing">
          {voice.interim && (
            <div className="mb-2.5 flex flex-col items-end pl-10">
              <span className="mb-1 inline-flex items-center gap-1 text-[0.72rem] text-ink-3">
                <Mic size={12} aria-hidden /> You said
              </span>
              <p className="max-w-full rounded-[1.25rem] rounded-br-md bg-ink px-4 py-2.5 text-[1rem] break-words text-paper" lang={lang} data-testid="processing-transcript">
                {voice.interim}
              </p>
            </div>
          )}
          <div className="flex items-center gap-2 rounded-2xl border border-line bg-paper px-4 py-3">
            <Loader2 size={18} className="shrink-0 animate-spin text-emerald" aria-hidden />
            <p className="flex-1 text-sm text-ink-2" lang={lang}>{processingLabel}</p>
            <button type="button" onClick={cancelVoice} className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm text-ink-3 hover:bg-sand">
              <X size={15} aria-hidden /> Cancel
            </button>
          </div>
        </div>
      )}

      <PendingPanel />
      {nextDemo >= 0 && demoDone.length > 0 && !listening && !processing && (
        <button type="button" onClick={runNextDemo} className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-2 text-left hover:bg-sand" data-testid="demo-next">
          <span className="min-w-0">
            <span className="eyebrow block">Next demo step · text simulation</span>
            <span className="block truncate text-ink">“{DEMO_STEPS[nextDemo].text}”</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-emerald" aria-hidden />
        </button>
      )}
      <div ref={endRef} />
    </Sheet>
  );
}
