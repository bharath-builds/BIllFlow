import { useState } from 'react';
import { Check, Flame, Stethoscope, X } from 'lucide-react';
import { checkAi, useDevice, usesNaturalVoice } from '../assistant/device';
import { resetVoiceHealth } from '../state/voiceController';
import { useStore } from '../state/store';
import { indicSttReachable } from '../voice/indicStt';
import { checkNatural, resetNaturalHealth, warmAllNatural } from '../voice/naturalVoice';
import { recognitionSupported } from '../voice/recognition';
import { whisperReachable } from '../voice/whisper';

type Row = { key: string; label: string; ok: boolean; detail: string; essential?: boolean };

/** Can this browser keep the shop's data? A write-and-read in local storage. */
function storageWorks(): boolean {
  try {
    const k = '__billflow_stage_check';
    localStorage.setItem(k, '1');
    const ok = localStorage.getItem(k) === '1';
    localStorage.removeItem(k);
    return ok;
  } catch {
    return false;
  }
}

/** Microphone state without opening the permission prompt. */
async function micState(): Promise<{ ok: boolean; detail: string }> {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, detail: 'This browser gives no microphone access here (it needs localhost or HTTPS). Typing still works.' };
  try {
    const p = await navigator.permissions?.query({ name: 'microphone' as PermissionName });
    if (p?.state === 'granted') return { ok: true, detail: 'Allowed.' };
    if (p?.state === 'denied') return { ok: false, detail: 'Blocked for this site. Allow it from the address bar, or type instead.' };
    return { ok: true, detail: 'Not asked yet: the browser will ask on the first tap of the mic.' };
  } catch {
    return { ok: true, detail: 'Available; the browser will ask on the first tap of the mic.' };
  }
}

/**
 * One tap before going on stage: which local pieces are running, and a warm-up so the first
 * reply is not a cold start. It only reports; nothing here changes the shop's data. Billing by
 * typing needs none of the services, so only storage is marked essential.
 */
export function StageCheck() {
  const lang = useStore((s) => s.data.settings.lang);
  const { settings } = useDevice();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<'check' | 'warm' | null>(null);
  const [warmNote, setWarmNote] = useState('');

  async function runCheck() {
    setBusy('check');
    resetVoiceHealth();
    resetNaturalHealth();
    const [natural, indic, whisper, ai, mic] = await Promise.all([
      checkNatural(settings.tts.url, usesNaturalVoice(lang, settings.tts) ? lang : 'te'),
      indicSttReachable(settings.stt.indicUrl, 'te'),
      whisperReachable(settings.stt.url),
      checkAi(),
      micState(),
    ]);
    setRows([
      { key: 'storage', label: 'Saving on this device', ok: storageWorks(), essential: true, detail: storageWorks() ? 'Bills and udhaar save here.' : 'This browser cannot save. Do not demo in a private window.' },
      { key: 'mic', label: 'Microphone', ...mic },
      { key: 'browser-stt', label: 'Browser speech recognition', ok: recognitionSupported(), detail: recognitionSupported() ? 'Available: hears all six languages.' : 'Not in this browser: use Chrome or Edge, or the local engines below.' },
      { key: 'natural', label: `Natural voice (${settings.tts.url})`, ok: natural.ok && natural.voiceReady, detail: natural.detail },
      { key: 'indic', label: `Indian-language listening (${settings.stt.indicUrl})`, ok: indic, detail: indic ? 'Running: hears Telugu, Tamil, Marathi and Bengali when there is no internet (or when switched on below).' : 'Not running: optional; those languages are heard by the browser, like Hindi.' },
      { key: 'whisper', label: `Offline listening, Whisper (${settings.stt.url})`, ok: whisper, detail: whisper ? 'Running: voice works without internet.' : 'Not running: start it with scripts/start-whisper.sh for offline voice.' },
      {
        key: 'ai',
        label: `Local AI (${settings.ai.model})`,
        ok: ai === 'ok',
        detail: ai === 'ok' ? (settings.ai.enabled ? 'Running and switched on.' : 'Running, but switched off below.') : 'Not running: the app uses the parser alone, which handles every money line.',
      },
    ]);
    setBusy(null);
  }

  async function warmUp() {
    setBusy('warm');
    setWarmNote('');
    resetVoiceHealth();
    resetNaturalHealth();
    const started = Date.now();
    const ready = await warmAllNatural(settings.tts.url, lang, fetch, (l) => usesNaturalVoice(l, settings.tts));
    void indicSttReachable(settings.stt.indicUrl, 'te'); // loads the listening model in the background
    const secs = Math.round((Date.now() - started) / 100) / 10;
    setWarmNote(ready.length ? `Voices ready: ${ready.join(', ')} (${secs} s).` : 'No natural voice answered. The device voice will be used.');
    setBusy(null);
  }

  return (
    <section className="card mt-5 p-5 md:p-6" aria-labelledby="stage-title" data-testid="stage-check">
      <h2 id="stage-title" className="h-section">
        Stage readiness
      </h2>
      <p className="mt-2 text-sm text-ink-2">Check what is running on this computer, then warm the voices so the first reply is quick. Typing a bill works even if everything below is off.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <button type="button" className="btn btn-primary flex-1" onClick={() => void runCheck()} disabled={busy !== null} data-testid="stage-run">
          <Stethoscope size={18} aria-hidden /> {busy === 'check' ? 'Checking…' : 'Check readiness'}
        </button>
        <button type="button" className="btn btn-outline flex-1" onClick={() => void warmUp()} disabled={busy !== null} data-testid="stage-warm">
          <Flame size={18} aria-hidden /> {busy === 'warm' ? 'Warming… (first time can take ~30 s)' : 'Warm up voices'}
        </button>
      </div>
      {warmNote && (
        <p className="mt-3 text-sm text-ink-2" role="status" data-testid="stage-warm-note">
          {warmNote}
        </p>
      )}
      {rows && (
        <ul className="mt-3 divide-y divide-line" aria-label="Readiness results" data-testid="stage-results">
          {rows.map((r) => (
            <li key={r.key} className="flex gap-3 py-3" data-testid={`stage-${r.key}`} data-ok={r.ok}>
              <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${r.ok ? 'bg-emerald-tint text-emerald' : r.essential ? 'bg-danger/10 text-danger' : 'bg-amber-tint text-amber'}`} aria-hidden>
                {r.ok ? <Check size={14} /> : <X size={14} />}
              </span>
              <span>
                <span className="block font-medium text-ink">
                  {r.label}
                  <span className="sr-only">{r.ok ? ': ready' : ': not ready'}</span>
                </span>
                <span className="block text-sm text-ink-3">{r.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
