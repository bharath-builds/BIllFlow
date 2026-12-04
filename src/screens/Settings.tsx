import { useEffect, useState } from 'react';
import { Check, Download, Play, RotateCcw, ShieldCheck, Sparkles, X } from 'lucide-react';
import { AssistantKnowledge } from '../components/AssistantKnowledge';
import { CloudBackup } from '../components/CloudBackup';
import { LocalAiSettings } from '../components/LocalAiSettings';
import { PageHeader, Sheet, Toggle } from '../components/ui';
import { exportJson } from '../storage/persistence';
import { resetDemoData, setLanguage, toast, updateSettings, useStore } from '../state/store';
import { LANGUAGE_ORDER, LANGUAGES, getPack } from '../voice/languages';
import { recognitionSupported } from '../voice/recognition';
import { listVoices, synthesisSupported, voiceQuality, voicesReady } from '../voice/synthesis';
import { replay } from '../state/voiceController';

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
  const [shopName, setShopName] = useState(settings.shopName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const pack = getPack(settings.lang);
  const voiceOk = voices.length > 0;
  const rate = settings.speechRate ?? 0.95;

  useEffect(() => {
    let live = true;
    void voicesReady().then(() => live && setVoices(listVoices(pack.speechLocale)));
    return () => {
      live = false;
    };
  }, [pack.speechLocale]);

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

      <section className="card p-5 md:p-6" aria-labelledby="shop-title">
        <h2 id="shop-title" className="text-[1.5rem] text-ink">
          Shop
        </h2>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (shopName.trim()) {
              updateSettings({ shopName: shopName.trim() });
              toast('Shop name saved.', 'success');
            }
          }}
        >
          <label htmlFor="settings-shop" className="sr-only">
            Shop name
          </label>
          <input id="settings-shop" className="field" value={shopName} onChange={(e) => setShopName(e.target.value)} maxLength={40} />
          <button className="btn btn-outline shrink-0" type="submit">
            Save
          </button>
        </form>
        <div className="mt-4 border-t border-line pt-4">
          <a href="#/welcome" className="btn btn-outline w-full sm:w-auto" data-testid="settings-welcome">
            <Sparkles size={18} aria-hidden /> Open welcome page
          </a>
        </div>
      </section>

      <CloudBackup />

      <section className="card mt-5 p-5 md:p-6" aria-labelledby="lang-title">
        <h2 id="lang-title" className="text-[1.5rem] text-ink">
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
        {synthesisSupported() && (
          <div className="mt-2 border-t border-line pt-4" data-testid="voice-settings">
            <label htmlFor="settings-voice" className="block text-sm font-medium text-ink-2">
              Assistant voice
            </label>
            <div className="mt-1.5 flex gap-2">
              <select
                id="settings-voice"
                className="field"
                value={settings.voiceURI ?? ''}
                onChange={(e) => updateSettings({ voiceURI: e.target.value || null })}
                disabled={!voiceOk}
              >
                <option value="">{voiceOk ? `Automatic — best ${pack.label} voice (${voices[0]?.name})` : `No ${pack.label} voice installed`}</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                    {voiceQuality(v) >= 3 ? ' · natural' : ''}
                    {v.localService ? ' · offline' : ''}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-outline shrink-0" onClick={preview} disabled={!voiceOk}>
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
              Voices come from this device. For the most natural sound, Chrome offers Google voices and Edge offers Microsoft “Natural” voices; on Android, install the Hindi/Indian-language voice data in Speech Services by Google.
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
            ok={synthesisSupported() && voiceOk}
            label={`Spoken replies in ${pack.label}`}
            detail={!synthesisSupported() ? 'Speech output is not available in this browser.' : voiceOk ? 'A matching voice is installed on this device.' : `No ${pack.label} voice is installed on this device; replies are shown as text.`}
          />
        </ul>
      </section>

      <AssistantKnowledge />

      <LocalAiSettings />

      <section className="card mt-5 p-5 md:p-6" aria-labelledby="data-title">
        <h2 id="data-title" className="text-[1.5rem] text-ink">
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
          {isDemo && (
            <button type="button" className="btn btn-outline flex-1 text-danger" onClick={() => setConfirmReset(true)} data-testid="reset-demo">
              <RotateCcw size={18} aria-hidden /> Reset demo data
            </button>
          )}
        </div>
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
        <p className="text-ink-2">All bills, payments, customers and remembered rates on this device will be replaced with the sample shop. This cannot be undone — export first if you need a copy.</p>
      </Sheet>
    </div>
  );
}
