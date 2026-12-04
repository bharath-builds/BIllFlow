import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Keyboard, MicOff, RotateCcw, SendHorizontal, Volume2 } from 'lucide-react';
import { DEMO_STEPS, EXAMPLES } from '../data/examples';
import { closeAssistant, markDemoStep, useStore, type Exchange } from '../state/store';
import { cancelVoice, replay, startListening, stopListening, submitTyped } from '../state/voiceController';
import { getPack } from '../voice/languages';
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

function ExchangeView({ ex, latest, speaking }: { ex: Exchange; latest: boolean; speaking: boolean }) {
  return (
    <li className={latest ? 'anim-rise' : 'opacity-70'}>
      {ex.heard && (
        <div className="mb-2 flex flex-col items-end">
          <span className="text-xs text-ink-3">{SOURCE_LABEL[ex.source]}</span>
          <p className="mt-0.5 max-w-[85%] rounded-2xl rounded-tr-md bg-sand px-4 py-2 text-ink" lang="und">
            {ex.heard}
          </p>
        </div>
      )}
      <p className={`rounded-2xl rounded-tl-md border px-4 py-3 text-[1.05rem] text-ink ${TONE_STYLE[ex.result.tone]}`} data-testid={latest ? 'assistant-response' : undefined}>
        {ex.result.message}
      </p>
      {latest && (
        <div className="mt-1.5 flex items-center gap-2 pl-1">
          {speaking ? (
            <span className="inline-flex items-center gap-2 text-sm text-emerald">
              <SpeakingBars /> Speaking…
            </span>
          ) : (
            <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-sm text-ink-3 hover:bg-sand hover:text-ink" onClick={() => void replay(ex.result.message)}>
              <Volume2 size={16} aria-hidden /> Hear again
            </button>
          )}
        </div>
      )}
    </li>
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
  const demoDone = useStore((s) => s.demoProgress);
  const nextDemo = demoMode ? DEMO_STEPS.findIndex((_, i) => !demoDone.includes(i)) : -1;
  const runNextDemo = () => {
    markDemoStep(nextDemo);
    submitTyped(DEMO_STEPS[nextDemo].text, 'demo');
  };

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' });
  }, [exchanges.length, voice.status]);

  const close = () => {
    if (voice.status === 'listening') cancelVoice();
    closeAssistant();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    submitTyped(text, 'text');
    setText('');
  };

  const listening = voice.status === 'listening';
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
          <input
            ref={input}
            id="command-input"
            data-testid="command-input"
            className="field"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Type: ${EXAMPLES[lang][0]}`}
            autoComplete="off"
            enterKeyHint="send"
          />
          <button type="submit" className="icon-btn shrink-0 bg-ink text-paper hover:!bg-ink-2" aria-label="Send typed command" disabled={!text.trim()}>
            <SendHorizontal size={20} aria-hidden />
          </button>
          <MicButton size="inline" />
        </form>
      }
    >
      {listening && (
        <div className="py-6 text-center" aria-live="polite">
          <p className="min-h-[3.5rem] font-serif text-[1.9rem] leading-snug text-ink italic" data-testid="interim">
            {voice.interim || 'Speak now…'}
          </p>
          <button type="button" className="btn btn-outline mt-4" onClick={stopListening}>
            Done speaking
          </button>
        </div>
      )}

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
        <ol className="space-y-4 pt-1" aria-live="polite" aria-relevant="additions">
          {recent.map((ex, i) => (
            <ExchangeView key={ex.id} ex={ex} latest={i === recent.length - 1} speaking={voice.status === 'speaking'} />
          ))}
        </ol>
      ) : (
        !listening && (
          <div className="pt-1">
            <p className="text-ink-2">Speak or type a command — or say “help”. Try:</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES[lang].map((ex) => (
                <li key={ex}>
                  <button type="button" className="chip" onClick={() => submitTyped(ex, 'text')}>
                    “{ex}”
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      <PendingPanel />
      {nextDemo >= 0 && demoDone.length > 0 && !listening && (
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
