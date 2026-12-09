import { useState } from 'react';
import { businessOf } from '../domain/business';
import { profileOf } from '../data/businesses';
import { Check, ChevronDown, Play, Sparkles } from 'lucide-react';
import { markDemoStep, openAssistant, useStore } from '../state/store';
import { submitTyped } from '../state/voiceController';

/**
 * Guided walkthrough for evaluators. Each step sends its text through the real
 * parser and executor exactly as if it had been typed — labelled as text
 * simulation, not microphone input.
 *
 * Phones get a stepper: one large "Up next" card and the full list folded away.
 * Wider screens show the list open beside it.
 */
export function DemoGuide({ compact = false }: { compact?: boolean }) {
  const done = useStore((s) => s.demoProgress);
  const DEMO_STEPS = useStore((s) => profileOf(businessOf(s.data.settings.category)).demoSteps);
  const next = DEMO_STEPS.findIndex((_, i) => !done.includes(i));
  const [showAll, setShowAll] = useState(false);
  const total = DEMO_STEPS.length;
  const pct = Math.round((done.length / total) * 100);

  const run = (i: number) => {
    markDemoStep(i);
    openAssistant(false);
    submitTyped(DEMO_STEPS[i].text, 'demo');
  };

  return (
    <section aria-labelledby="demo-title" className="card overflow-hidden" data-testid="demo-guide">
      <div className="p-5 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5 !text-emerald">
              <Sparkles size={13} aria-hidden /> Guided demo
            </p>
            <h2 id="demo-title" className="mt-1.5 text-[1.55rem] leading-tight text-ink">
              A day at the counter, step by step
            </h2>
          </div>
          <span className="num shrink-0 rounded-full bg-sand px-2.5 py-1 text-sm text-ink-2" aria-label={`${done.length} of ${total} steps done`}>
            {done.length}/{total}
          </span>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-sand" aria-hidden>
          <div className="h-full rounded-full bg-emerald transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>

        {next >= 0 ? (
          <button
            type="button"
            onClick={() => run(next)}
            data-testid={`demo-step-${next}`}
            className="group mt-5 flex w-full items-center gap-4 rounded-[1.4rem] bg-ink p-4 text-left text-paper shadow-[0_18px_40px_-22px_rgb(29_27_24/0.7)] transition-transform active:scale-[0.99] md:p-5"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[0.7rem] font-semibold tracking-[0.14em] text-emerald-tint/70 uppercase">
                Step {next + 1} · up next
              </span>
              <span className="mt-1 block text-[1.15rem] font-medium">{DEMO_STEPS[next].label}</span>
              <span className="mt-1 line-clamp-2 block font-serif text-[1.1rem] leading-snug text-paper/75 italic">“{DEMO_STEPS[next].text}”</span>
            </span>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald text-white transition-transform group-hover:scale-105">
              <Play size={18} fill="currentColor" aria-hidden />
            </span>
          </button>
        ) : (
          <p className="mt-5 flex items-center gap-3 rounded-[1.4rem] bg-emerald-wash p-4 text-ink">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald text-white">
              <Check size={18} aria-hidden />
            </span>
            All {total} steps done. Every one ran through the real parser.
          </p>
        )}

        <p className="mt-3 text-xs text-ink-3">Text simulation — each step runs through the real command parser, no microphone needed.</p>
      </div>

      {/* Phones: the full list folds away. Wider screens: always open. */}
      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        aria-expanded={showAll}
        className="flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-sm font-medium text-ink-2 md:hidden"
      >
        {showAll ? 'Hide steps' : `Show all ${total} steps`}
        <ChevronDown size={16} className={`transition-transform ${showAll ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      <ol className={`${showAll ? 'grid' : 'hidden'} grid-cols-1 gap-2 border-t border-line p-4 md:grid md:p-6 ${compact ? '' : 'sm:grid-cols-2'}`}>
        {DEMO_STEPS.map((step, i) => {
          const isDone = done.includes(i);
          const isNext = i === next;
          return (
            <li key={i} className="min-w-0">
              <button
                type="button"
                onClick={() => run(i)}
                // The up-next card above carries this step's test id.
                data-testid={isNext ? undefined : `demo-step-${i}`}
                className={`flex min-h-12 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left transition-colors ${
                  isNext ? 'border-emerald bg-emerald-wash' : 'border-line bg-paper hover:border-line-strong'
                }`}
              >
                <span
                  className={`num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${
                    isDone ? 'bg-emerald text-white' : isNext ? 'bg-ink text-paper' : 'bg-sand text-ink-3'
                  }`}
                  aria-hidden
                >
                  {isDone ? <Check size={14} /> : isNext ? <Play size={12} fill="currentColor" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{step.label}</span>
                  <span className="block truncate text-xs text-ink-3">“{step.text}”</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
