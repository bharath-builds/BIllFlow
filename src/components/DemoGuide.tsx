import { Check, Play } from 'lucide-react';
import { DEMO_STEPS } from '../data/examples';
import { markDemoStep, openAssistant, useStore } from '../state/store';
import { submitTyped } from '../state/voiceController';

/**
 * Guided walkthrough for evaluators. Each chip sends its text through the real
 * parser and executor exactly as if it had been typed — labelled as text
 * simulation, not microphone input.
 */
export function DemoGuide({ compact = false }: { compact?: boolean }) {
  const done = useStore((s) => s.demoProgress);
  const next = DEMO_STEPS.findIndex((_, i) => !done.includes(i));

  const run = (i: number) => {
    markDemoStep(i);
    openAssistant(false);
    submitTyped(DEMO_STEPS[i].text, 'demo');
  };

  return (
    <section aria-labelledby="demo-title" className="card p-5 md:p-6" data-testid="demo-guide">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="demo-title" className="text-[1.6rem] text-ink">
          Guided demo
        </h2>
        <span className="num text-sm text-ink-3">
          {done.length}/{DEMO_STEPS.length}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink-3">Text simulation — each step runs through the real command parser, no microphone needed.</p>
      <ol className={`mt-4 grid gap-2 ${compact ? '' : 'sm:grid-cols-2'}`}>
        {DEMO_STEPS.map((step, i) => {
          const isDone = done.includes(i);
          const isNext = i === next;
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => run(i)}
                data-testid={`demo-step-${i}`}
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
                <span className="min-w-0">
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
