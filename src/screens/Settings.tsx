import { useEffect, useState } from 'react';
import { Check, Download, Gauge, Lock, Mic, Play, RotateCcw, ShieldCheck, Sparkles, Upload, X } from 'lucide-react';
import { AssistantKnowledge } from '../components/AssistantKnowledge';
import { CloudBackup } from '../components/CloudBackup';
import { LocalAiSettings } from '../components/LocalAiSettings';
import { ShopDetails } from '../components/ShopDetails';
import { StageCheck } from '../components/StageCheck';
import { ThemeSegmented } from '../components/ThemeToggle';
import { PageHeader, Sheet, Toggle } from '../components/ui';
import { exportJson, parseBackup } from '../storage/persistence';
import { hashPin, isValidPin, markUnlocked } from '../state/pin';
import type { AppData } from '../types';
import { resetDemoData, restoreBackup, setLanguage, toast, updateSettings, useStore } from '../state/store';
import { LANGUAGE_ORDER, LANGUAGES, getPack } from '../voice/languages';
import { recognitionSupported } from '../voice/recognition';
import { speakingVoices, stopSpeaking, synthesisSupported, voiceKind, voiceQuality, voicesReady } from '../voice/synthesis';
import { replay } from '../state/voiceController';
import { updateDevice, useDevice, usesNaturalVoice } from '../assistant/device';
import { checkNatural, NATURAL_VOICES, resetNaturalHealth, type NaturalHealth } from '../voice/naturalVoice';

function Capability({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex gap-3 py-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-emerald-tint text-emerald' : 'bg-amber-tint text-amber'}`} aria-hidden>
        {ok ? <Check size={14} /> : <X size={14} />}
      </span>
      <span>
        <span className="block font-medium text-ink">{label}</span>
        <span className="block text-sm text-ink-3">{detail}</span>
      </span>
    </li>
  );
}

export function Settings() {
  const data = useStore((s) => s.data);
  const isDemo = useStore((s) => s.scope === 'demo');
  const { settings } = data;
  const { tts } = useDevice().settings;
  const naturalVoice = NATURAL_VOICES[settings.lang];
  // This language's replies use the natural voice service (Telugu, Tamil, Marathi, Bengali by default).
  const natural = usesNaturalVoice(settings.lang, tts);
  const [naturalHealth, setNaturalHealth] = useState<NaturalHealth | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState<AppData | null>(null);
  const [newPin, setNewPin] = useState('');
  const scope = useStore((s) => s.scope);

  const pickBackup = async (file: File | undefined) => {
    if (!file) return;
    const parsed = parseBackup(await file.text());
    if (!parsed) return toast('That file is not a BillFlow backup.', 'error');
    setRestoreCandidate(parsed);
  };

  const savePin = async () => {
    if (!isValidPin(newPin)) return toast('Use 4 to 6 digits.', 'error');
    updateSettings({ pinHash: await hashPin(newPin, scope) });
    markUnlocked(scope);
    setNewPin('');
    toast('PIN set. BillFlow will ask for it when opened.', 'success');
  };
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const pack = getPack(settings.lang);
  const voiceOk = voices.length > 0;
  // Marathi on most devices: no Marathi voice, so the Hindi voice reads it (same script).
  const related = voiceOk && voiceKind(pack.speechLocale) === 'related';
  const rate = settings.speechRate ?? 0.95;

  useEffect(() => {
    let live = true;
    void voicesReady().then(() => live && setVoices(speakingVoices(pack.speechLocale)));
    return () => {
      live = false;
    };
  }, [pack.speechLocale]);

  useEffect(() => {
    let live = true;
    setNaturalHealth(null);
    if (natural) void checkNatural(tts.url, settings.lang).then((health) => live && setNaturalHealth(health));
    return () => {
      live = false;
    };
  }, [natural, tts.url, settings.lang]);

  const preview = () => void replay(pack.messages.balance('Ramesh', '920'));

  const exportData = () => {
    const blob = new Blob([exportJson(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `billflow-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Shop data exported.', 'success');
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow="Preferences" title="Settings" />
      <nav aria-label="Settings sections" className="sticky top-0 z-10 -mx-4 mb-4 no-scrollbar flex gap-2 overflow-x-auto bg-ivory/95 px-4 py-2 backdrop-blur md:-mx-10 md:px-10">
        {(
          [
            ['shop-title', 'Shop'],
            ['lang-title', 'Language & voice'],
            ['stage-title', 'Stage check'],
            ['cloud-title', 'Backup'],
            ['data-title', 'Data'],
            ['pin-title', 'PIN lock'],
            ['privacy-title', 'Privacy'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="chip shrink-0"
            onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })}
          >
            {label}
          </button>
        ))}
      </nav>

      <section className="card p-5 md:p-6" aria-labelledby="shop-title">
        <h2 id="shop-title" className="h-section">
          Shop
        </h2>
        <ShopDetails />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div>
            <p className="text-sm font-medium text-ink">Appearance</p>
            <p className="text-xs text-ink-3">Warm Ivory light mode or Slate dark mode for dim counters.</p>
          </div>
          <ThemeSegmented />
        </div>
        <div className="mt-4 border-t border-line pt-4">
          <a href="#/welcome" className="link-quiet" data-testid="settings-welcome">
            <Sparkles size={16} aria-hidden /> Open the welcome page
          </a>
        </div>
      </section>

      <CloudBackup />

      <section className="card mt-5 p-5 md:p-6" aria-labelledby="lang-title">
        <h2 id="lang-title" className="h-section">
          Language & voice
        </h2>
        <label htmlFor="settings-lang" className="mt-4 block text-sm font-medium text-ink-2">
          Speaking language
        </label>
        <select id="settings-lang" className="field mt-1.5" value={settings.lang} onChange={(e) => setLanguage(e.target.value as typeof settings.lang)} data-testid="language-select">
          {LANGUAGE_ORDER.map((code) => (
            <option key={code} value={code}>
              {LANGUAGES[code].nativeLabel} — {LANGUAGES[code].label}
            </option>
          ))}
        </select>
        <div className="mt-2 divide-y divide-line">
          <Toggle id="settings-speak" checked={settings.speak} onChange={(v) => updateSettings({ speak: v })} label="Spoken replies" description="Read totals, balances and questions aloud." />
          <Toggle id="settings-demo" checked={settings.demoMode} onChange={(v) => updateSettings({ demoMode: v })} label="Show guided demo" description="Step-by-step walkthrough on the home screen." />
        </div>
        {(synthesisSupported() || natural) && (
          <div className="mt-2 border-t border-line pt-4" data-testid="voice-settings">
            <label htmlFor="settings-voice" className="block text-sm font-medium text-ink-2">
              Assistant voice
            </label>
            <div className="mt-1.5 flex gap-2">
              <select
                id="settings-voice"
                className="field"
                value={natural ? 'natural' : settings.voiceURI ?? ''}
                onChange={(e) => {
                  stopSpeaking();
                  const pickNatural = e.target.value === 'natural';
                  resetNaturalHealth();
                  // For this language only, until the app is closed or a demo starts.
                  updateDevice({ tts: { natural: true, byLang: { ...tts.byLang, [settings.lang]: pickNatural } } });
                  if (!pickNatural) updateSettings({ voiceURI: e.target.value || null });
                }}
              >
                <option value="natural">{naturalVoice.label}</option>
                <optgroup label="Device voices">
                  <option value="">{voiceOk ? `Automatic — ${voices[0]?.name}${related ? ' (Hindi)' : ''}` : `No ${pack.label} device voice installed`}</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name}
                      {voiceQuality(v) >= 3 ? ' · natural' : ''}
                      {v.localService ? ' · offline' : ''}
                    </option>
                  ))}
                </optgroup>
              </select>
              <button type="button" className="btn btn-outline shrink-0" onClick={preview} disabled={!natural && !voiceOk}>
                <Play size={16} aria-hidden /> Preview
              </button>
            </div>
            <label htmlFor="settings-rate" className="mt-4 flex justify-between text-sm font-medium text-ink-2">
              <span>Speaking speed</span>
              <span className="num text-ink-3">{rate < 0.9 ? 'Slow' : rate > 1.05 ? 'Fast' : 'Normal'} · {rate.toFixed(2)}×</span>
            </label>
            <input
              id="settings-rate"
              type="range"
              min={0.7}
              max={1.3}
              step={0.05}
              value={rate}
              onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
              className="mt-2 h-12 w-full accent-[var(--color-emerald)]"
            />
            <p className="text-sm text-ink-3">
              {natural
                ? naturalHealth === null
                  ? `Checking ${naturalVoice.label}…`
                  : naturalHealth.voiceReady
                    ? `${naturalVoice.label} is available. ${voiceOk ? `${voices.find((v) => v.voiceURI === settings.voiceURI)?.name ?? voices[0]?.name} is the device fallback if the voice service is unavailable.` : 'Replies appear as text if the voice service is unavailable.'}`
                    : `${naturalVoice.label} is unavailable. ${naturalHealth.detail}`
                : `Replies use ${voices.find((v) => v.voiceURI === settings.voiceURI)?.name ?? voices[0]?.name ?? 'the device voice'}.${NATURAL_VOICES[settings.lang].deviceDefault ? '' : ' Choose the natural voice above to use the BillFlow voice service.'}`}
            </p>
          </div>
        )}
        <ul className="mt-3 divide-y divide-line border-t border-line">
          <Capability
            ok={recognitionSupported()}
            label="Speech recognition"
            detail={recognitionSupported() ? `Available in this browser (${pack.speechLocale}). Chrome usually needs internet for this.` : 'Not available in this browser. Typing and manual billing work fully.'}
          />
          <Capability
            ok={Boolean(natural && naturalHealth?.voiceReady) || (synthesisSupported() && voiceOk)}
            label={`Spoken replies in ${pack.label}`}
            detail={natural && naturalHealth?.voiceReady ? `Replies use ${naturalVoice.label}.` : !synthesisSupported() ? 'Speech output is not available in this browser.' : voiceOk ? (related ? `No ${pack.label} device voice is installed, so a Hindi voice reads the replies (same script).` : 'A matching device voice is available as a fallback.') : `No ${pack.label} device voice is installed; replies are shown as text when the voice service is unavailable.`}
          />
        </ul>
      </section>

      <AssistantKnowledge />

      <LocalAiSettings />

      <StageCheck />

      <section className="card mt-5 p-5 md:p-6" aria-labelledby="data-title">
        <h2 id="data-title" className="h-section">
          Your data
        </h2>
        <p className="mt-2 flex gap-2 text-sm text-ink-2">
          <ShieldCheck size={18} className="shrink-0 text-emerald" aria-hidden />
          {isDemo
            ? 'This is the sample shop. Its records stay in this browser only.'
            : 'Your books are saved on this phone first, so billing works offline. No audio is stored.'}
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <button type="button" className="btn btn-outline flex-1" onClick={exportData}>
            <Download size={18} aria-hidden /> Export JSON
          </button>
          <label className="btn btn-outline flex-1 cursor-pointer">
            <Upload size={18} aria-hidden /> Restore from file
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void pickBackup(e.target.files?.[0])} data-testid="restore-file" />
          </label>
          {isDemo && (
            <button type="button" className="btn btn-outline flex-1 text-danger" onClick={() => setConfirmReset(true)} data-testid="reset-demo">
              <RotateCcw size={18} aria-hidden /> Reset demo data
            </button>
          )}
        </div>
      </section>

      {restoreCandidate && (
        <section className="card mt-3 border-amber/40 bg-amber-tint/60 p-5" aria-label="Confirm restore" data-testid="restore-confirm">
          <p className="text-ink">
            Replace the books on this device with the backup? It has {restoreCandidate.bills.length} bills, {restoreCandidate.customers.length} customers and {restoreCandidate.products.length} products.
            What is here now will be replaced — export it first if you need it.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" className="btn btn-outline" onClick={() => setRestoreCandidate(null)}>Cancel</button>
            <button type="button" className="btn btn-amber" onClick={() => { restoreBackup(restoreCandidate); setRestoreCandidate(null); }}>Restore</button>
          </div>
        </section>
      )}

      <section className="card mt-5 p-5 md:p-6" aria-labelledby="pin-title">
        <h2 id="pin-title" className="flex items-center gap-2 h-section">
          <Lock size={20} aria-hidden /> Owner PIN
        </h2>
        <p className="mt-2 text-sm text-ink-2">
          Ask for a PIN when BillFlow is opened on this phone. It stops others from opening your books on an unattended phone; it does not encrypt them.
        </p>
        {settings.pinHash ? (
          <button type="button" className="btn btn-outline mt-4" onClick={() => { updateSettings({ pinHash: null }); toast('PIN removed.', 'success'); }} data-testid="pin-remove">
            Remove PIN
          </button>
        ) : (
          <div className="mt-4 flex max-w-xs gap-2">
            <input className="field num" type="password" inputMode="numeric" maxLength={6} placeholder="4–6 digits" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} aria-label="New PIN" data-testid="pin-new" />
            <button type="button" className="btn btn-primary shrink-0" onClick={() => void savePin()} data-testid="pin-save">Set PIN</button>
          </div>
        )}
      </section>

      <section className="card mt-5 p-5 md:p-6" aria-labelledby="privacy-title" data-testid="privacy">
        <h2 id="privacy-title" className="flex items-center gap-2 h-section">
          <Mic size={20} aria-hidden /> Microphone and privacy
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-2">
          <li>The microphone listens only after you tap it. BillFlow never stores audio.</li>
          <li>
            By default, speech is turned into text by your browser&apos;s speech service. In Chrome that service is Google&apos;s, so the audio of what you say is sent to Google to be transcribed.
            To keep audio on this computer, turn on local speech recognition (whisper) under Local AI above.
          </li>
          <li>Bills, customers and udhaar are saved on this phone first. If you sign in, they are also backed up to your own BillFlow cloud account. One shop can never see another shop&apos;s records.</li>
          <li>Reminders are never sent automatically: you review each one and send it yourself from WhatsApp or SMS.</li>
          <li>Usage metrics stay on this device and contain no audio or customer names.</li>
        </ul>
        <a href="#/metrics" className="btn btn-outline mt-4 inline-flex" data-testid="open-metrics">
          <Gauge size={18} aria-hidden /> Usage metrics
        </a>
      </section>

      <p className="mt-8 text-center text-sm text-ink-3">
        BillFlow · Speak. Bill. Done. <br /> Fonts: Instrument Serif, DM Sans and Noto Sans (SIL Open Font License).
      </p>

      <Sheet
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        eyebrow="Reset"
        title="Reset demo data?"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="btn btn-outline" onClick={() => setConfirmReset(false)}>
              Keep data
            </button>
            <button
              type="button"
              className="btn btn-danger"
              data-testid="confirm-reset"
              onClick={() => {
                resetDemoData();
                setConfirmReset(false);
              }}
            >
              Reset
            </button>
          </div>
        }
      >
        <p className="text-ink-2">The demo shop will be emptied: all bills, payments, customers, products and remembered rates on this device are removed. Try Demo on the welcome page sets it up again. This cannot be undone — export first if you need a copy.</p>
      </Sheet>
    </div>
  );
}
