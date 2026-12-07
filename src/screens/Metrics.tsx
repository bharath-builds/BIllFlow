import { useMemo, useState } from 'react';
import { Activity, Gauge, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/ui';
import { clearEvents, loadEvents, summarize } from '../state/metrics';
import { toast, useStore } from '../state/store';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const sec = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)} s`);
const ms = (v: number | null) => (v === null ? '—' : v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(1)} s`);

function Tile({ label, value, hint, testId }: { label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-ink-3">{label}</p>
      <p className="num mt-1 text-[1.8rem] leading-none text-ink" data-testid={testId}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

/**
 * Pilot metrics for today, measured on this device. The targets are the strategy's proposed
 * validation gates, not results: a real pilot in real shops decides whether they are met.
 */
export function Metrics() {
  const scope = useStore((s) => s.scope);
  const data = useStore((s) => s.data);
  const exchanges = useStore((s) => s.exchanges);
  const [tick, setTick] = useState(0);
  // Re-read after every command (exchanges change) or a clear.
  const m = useMemo(() => summarize(loadEvents(scope), data), [scope, data, exchanges, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const targets: { label: string; target: string; now: string; met: boolean | null }[] = [
    { label: 'Routine bills completed by voice', target: '≥ 70%', now: pct(m.voiceShare), met: m.voiceShare === null ? null : m.voiceShare >= 0.7 },
    { label: 'Bills reversed after saving', target: 'Declining', now: String(m.reversedBills), met: null },
    { label: 'Duplicate saved bills', target: '0', now: '0 (blocked by bill id)', met: true },
    { label: 'Voice commands not understood', target: 'Declining', now: pct(m.notUnderstoodRate), met: null },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow="Pilot" title="Usage metrics" />
      <p className="-mt-2 mb-5 text-sm text-ink-3">
        Today, on this device. Counted from your own use only: no audio, no customer names, never uploaded.
      </p>

      <section className="card mb-4 flex items-center gap-4 p-5" aria-label="North-star metric">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-tint text-emerald" aria-hidden>
          <Gauge size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-3">Correct voice transactions today</p>
          <p className="num text-[2.4rem] leading-none text-ink" data-testid="north-star">
            {m.correctVoiceTransactions}
          </p>
          <p className="mt-1 text-xs text-ink-3">Bills and payments made by speaking (or typing to the assistant), saved once, and not reversed.</p>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Bills saved" value={String(m.savedBills)} hint={`${m.voiceBills} by voice · ${m.manualBills} by buttons`} testId="metric-bills" />
        <Tile label="Voice share" value={pct(m.voiceShare)} hint="of saved bills" />
        <Tile label="Asked to clarify" value={pct(m.clarificationRate)} hint={`of ${m.voiceCommands} spoken commands`} />
        <Tile label="Bill time (median)" value={sec(m.medianBillSec)} hint={`slowest 5%: ${sec(m.p95BillSec)}`} />
        <Tile label="Voice reply time" value={ms(m.medianLatencyMs)} hint={`slowest 5%: ${ms(m.p95LatencyMs)}`} />
        <Tile label="Speech end → first sound" value={ms(m.medianFirstAudioMs)} hint={`slowest 5%: ${ms(m.p95FirstAudioMs)}`} testId="metric-first-audio" />
        <Tile label="Reversed bills" value={String(m.reversedBills)} hint="corrections after saving" />
      </div>

      <section className="card mt-5 p-5" aria-label="Voice share against target">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 font-medium text-ink">By voice today</p>
          <p className="num shrink-0 text-sm whitespace-nowrap text-ink-3">
            <span className={m.voiceShare !== null && m.voiceShare >= 0.7 ? 'text-emerald' : 'text-ink'}>{pct(m.voiceShare)}</span> · target 70%
          </p>
        </div>
        {/* Bullet bar: the fill is today, the dark tick is the pilot target. */}
        <div
          className="relative mt-3 h-3 rounded-full bg-sand"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={m.voiceShare === null ? undefined : Math.round(m.voiceShare * 100)}
          aria-label={`Voice share ${pct(m.voiceShare)}, target 70%`}
        >
          <span
            className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ${m.voiceShare !== null && m.voiceShare >= 0.7 ? 'bg-emerald' : 'bg-amber'}`}
            style={{ width: `${Math.round((m.voiceShare ?? 0) * 100)}%` }}
          />
          <span className="absolute -top-1 -bottom-1 left-[70%] w-0.5 rounded-full bg-ink" aria-hidden />
        </div>
        <p className="mt-2 text-xs text-ink-3">{m.voiceShare === null ? 'No bills saved today yet.' : m.voiceShare >= 0.7 ? 'At or above the pilot target.' : 'Below the pilot target so far today.'}</p>
      </section>

      <section className="card mt-5 p-5" aria-label="Pilot targets">
        <h2 className="flex items-center gap-2 h-section">
          <Activity size={20} aria-hidden /> Pilot targets
        </h2>
        <p className="mt-1 text-sm text-ink-3">Proposed gates for a 2-week, 5-shop pilot. Not achieved results.</p>
        <ul className="mt-3 divide-y divide-line">
          {targets.map((t) => (
            <li key={t.label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm">
              <span className="text-ink-2">{t.label}</span>
              <span className="num ml-auto text-right">
                <span className={t.met === true ? 'text-emerald' : t.met === false ? 'text-amber' : 'text-ink'}>{t.now}</span>
                <span className="text-ink-3"> · target {t.target}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <button
        type="button"
        className="btn btn-quiet mt-4 text-sm"
        onClick={() => {
          clearEvents(scope);
          setTick(tick + 1);
          toast('Metrics cleared on this device.', 'success');
        }}
      >
        <Trash2 size={15} aria-hidden /> Clear metrics
      </button>
    </div>
  );
}
