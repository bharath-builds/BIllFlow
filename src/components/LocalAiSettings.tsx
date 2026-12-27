import { useEffect, useState } from 'react';
import { Cpu, RefreshCw, Volume2 } from 'lucide-react';
import { checkAi, updateDevice, useDevice, type Health } from '../assistant/device';
import { checkWhisper } from '../voice/whisper';
import { selfHearingTest } from '../voice/bargeIn';
import { say } from '../state/voiceController';
import { getState } from '../state/store';
import { getPack } from '../voice/languages';
import { Toggle } from './ui';
import { DEMO_CREDIT, NATURAL_VOICES, checkNatural, warmNatural, type NaturalHealth } from '../voice/naturalVoice';
import { useStore } from '../state/store';
import { HOSTED_AI } from '../cloud/ai';

const HEALTH_TEXT: Record<Health, string> = {
  unknown: 'Not checked yet',
  checking: 'Checking…',
  ok: 'Running on this computer',
  down: 'Not reachable — basic mode is used',
};

function Status({ health, testId }: { health: Health; testId: string }) {
  const tone = health === 'ok' ? 'text-emerald' : health === 'down' ? 'text-amber' : 'text-ink-3';
  return (
    <span className={`text-sm ${tone}`} data-testid={testId}>
      {HEALTH_TEXT[health]}
    </span>
  );
}

/**
 * Optional local AI on this computer: a language model (Ollama) for sentences
 * the built-in parser does not understand, and whisper.cpp for speech
 * recognition. Both are off by default; the app works fully without them.
 */
export function LocalAiSettings() {
  const { settings, aiHealth, sttHealth } = useDevice();
  const [url, setUrl] = useState(settings.ai.url);
  const [model, setModel] = useState(settings.ai.model);
  const [sttUrl, setSttUrl] = useState(settings.stt.url);

  useEffect(() => {
    if (settings.ai.enabled && aiHealth === 'unknown') void checkAi();
  }, [settings.ai.enabled, aiHealth]);
  useEffect(() => {
    if (settings.stt.provider === 'whisper' && sttHealth === 'unknown') void checkWhisper();
  }, [settings.stt.provider, sttHealth]);

  return (
    <section className="card mt-5 p-5 md:p-6" aria-labelledby="ai-title" data-testid="local-ai">
      <h2 id="ai-title" className="flex items-center gap-2 h-section">
        <Cpu size={22} className="text-emerald" aria-hidden /> Local AI <span className="text-sm font-normal text-ink-3">(optional, this computer only)</span>
      </h2>
      <p className="mt-1 text-sm text-ink-3">
        Everything works without these. They run on this computer for free; nothing is sent to the internet. {HOSTED_AI ? '' : 'Phones use the built-in assistant.'}
      </p>
      {HOSTED_AI && (
        <p className="mt-2 text-sm text-ink-2" data-testid="hosted-ai-note">
          When you are signed in and no local model is running, a sentence the built-in assistant does not understand is sent to a hosted AI (Google Gemini) with the matching product and customer names, the open bill and the last few replies. Switch the language model off below to stop this.
        </p>
      )}

      <div className="mt-3 divide-y divide-line">
        <Toggle
          id="ai-enabled"
          checked={settings.ai.enabled}
          onChange={(v) => updateDevice({ ai: { enabled: v, enabledChosen: true } })}
          label="Language model for unclear sentences"
          description="Used only when the built-in assistant does not understand. It can suggest an item or action; money is still confirmed by you, and any number you did not say is rejected."
        />
      </div>
      {settings.ai.enabled && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            updateDevice({ ai: { url: url.trim(), model: model.trim() } });
            void checkAi();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-ink-2">
              Ollama address
              <input className="field mt-1.5" value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
            <label className="block text-sm font-medium text-ink-2">
              Model
              <input className="field mt-1.5" value={model} onChange={(e) => setModel(e.target.value)} />
            </label>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Status health={aiHealth} testId="ai-health" />
            <button type="submit" className="btn btn-outline">
              <RefreshCw size={16} aria-hidden /> Save and check
            </button>
          </div>
          <p className="text-xs text-ink-3">Needs Ollama with the model pulled (for example: ollama pull qwen3:4b).</p>
        </form>
      )}

      <div className="mt-4 border-t border-line pt-4">
        <label htmlFor="stt-provider" className="block text-sm font-medium text-ink-2">
          Speech recognition
        </label>
        <select
          id="stt-provider"
          className="field mt-1.5"
          value={settings.stt.provider}
          onChange={(e) => updateDevice({ stt: { provider: e.target.value as 'browser' | 'whisper' } })}
          data-testid="stt-provider"
        >
          <option value="browser">This browser (default)</option>
          <option value="whisper">whisper.cpp on this computer</option>
        </select>
        {settings.stt.provider === 'whisper' && (
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              updateDevice({ stt: { url: sttUrl.trim() } });
              void checkWhisper();
            }}
          >
            <label className="block text-sm font-medium text-ink-2">
              whisper-server address
              <input className="field mt-1.5" value={sttUrl} onChange={(e) => setSttUrl(e.target.value)} />
            </label>
            <div className="flex items-center justify-between gap-3">
              <Status health={sttHealth} testId="stt-health" />
              <button type="submit" className="btn btn-outline">
                <RefreshCw size={16} aria-hidden /> Save and check
              </button>
            </div>
            <p className="text-xs text-ink-3">
              Your product names and nicknames are given to whisper as vocabulary hints, so it is more likely to spell them the way your shop does. It is not trained on your catalogue. If the server does not answer within 1.5 seconds, the browser’s recognition is used.
            </p>
          </form>
        )}
        <div className="mt-3">
          <Toggle
            id="stt-indic"
            checked={settings.stt.indic}
            onChange={(on) => updateDevice({ stt: { indic: on } })}
            label="Telugu, Tamil, Marathi, Bengali: IndicConformer on this computer"
            description="Off by default: every language is heard like Hindi, by the browser, which copes best with a noisy shop. Switch on to hear Telugu, Tamil, Marathi and Bengali with AI4Bharat’s IndicConformer (free, MIT) in the speech service on this computer (port 8766). With no internet it is used anyway, when running. Resets when the app is opened again."
          />
        </div>
      </div>

      <NaturalVoiceSettings />
      <ConversationSettings />
    </section>
  );
}

/** Conversation mode, and the self-hearing test that decides whether barge-in is safe on this device. */
function ConversationSettings() {
  const { settings } = useDevice();
  const [testing, setTesting] = useState(false);
  const v = settings.voice;
  const run = async () => {
    setTesting(true);
    // A real reply in the shop's language, at the shop's volume and voice.
    const sample = getPack(getState().data.settings.lang).messages.totalIs('450');
    const r = await selfHearingTest(async () => void (await say(sample)));
    updateDevice({ voice: { selfTest: r.ok ? 'passed' : 'failed', selfTestDetail: r.detail } });
    setTesting(false);
  };
  const bargeText =
    v.selfTest === 'passed' ? 'On: speak over the app to interrupt it.' : v.selfTest === 'failed' ? 'Off on this device.' : 'Not tested yet, so it is off.';
  return (
    <div className="mt-4 border-t border-line pt-4">
      <Toggle
        id="device-conversation"
        checked={v.conversation}
        onChange={(on) => {
          updateDevice({ voice: { conversation: on, conversationChosen: true } });
          if (on && v.selfTest === 'untested') void run();
        }}
        label="Hands-free listening"
        description="After each reply the microphone opens again by itself, so you do not tap it every time. It stops after a minute with nothing said, or when you tap Stop."
      />
      {v.conversation && (
        <div className="space-y-2 text-sm">
          <p className="text-ink-2" data-testid="barge-in-status">
            Interrupting: {testing ? 'testing… (the app will speak once)' : bargeText}
          </p>
          {v.selfTestDetail && !testing && <p className="text-xs text-ink-3">{v.selfTestDetail}</p>}
          <button type="button" className="btn btn-outline" disabled={testing} onClick={() => void run()}>
            <RefreshCw size={16} aria-hidden /> Test on this device
          </button>
          <p className="text-xs text-ink-3">
            The test plays the app’s voice with the microphone open. If the microphone hears it, interrupting stays off and the microphone stays closed while the app speaks.
          </p>
        </div>
      )}
    </div>
  );
}

/** Natural voice from the voice service on this computer. The device voice is always the fallback. */
function NaturalVoiceSettings() {
  const { settings } = useDevice();
  const lang = useStore((s) => s.data.settings.lang);
  const [url, setUrl] = useState(settings.tts.url);
  const [health, setHealth] = useState<NaturalHealth | null>(null);
  const [busy, setBusy] = useState<'' | 'checking' | 'warming' | 'speaking'>('');
  const voice = NATURAL_VOICES[lang];

  const check = async (address = settings.tts.url) => {
    setBusy('checking');
    const h = await checkNatural(address, lang);
    setHealth(h);
    if (h.voiceReady) {
      // Load the voice now: the first load takes seconds, and the shopkeeper should not wait for it mid-bill.
      setBusy('warming');
      await warmNatural(address, lang);
    }
    setBusy('');
  };
  useEffect(() => {
    if (settings.tts.natural) void check();
    // Re-check when the shop language changes; the address is checked on save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.tts.natural, lang]);

  const status = busy === 'checking' ? 'Checking…' : busy === 'warming' ? 'Loading the voice…' : (health?.detail ?? 'Not checked yet');
  const tone = busy ? 'text-ink-3' : health?.voiceReady ? 'text-emerald' : health ? 'text-amber' : 'text-ink-3';
  return (
    <div className="mt-4 border-t border-line pt-4">
      <Toggle
        id="tts-natural"
        checked={settings.tts.natural}
        onChange={(on) => updateDevice({ tts: { natural: on, naturalChosen: true } })}
        label="Natural voice on this computer"
        description="Telugu, Tamil, Marathi and Bengali replies are read by OmniVoice from the BillFlow voice service on this computer; Hindi and English use the browser's own voice. If the service is not running or is slow, the device voice reads the reply instead."
      />
      {settings.tts.natural && (
        <form
          className="mt-1 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            updateDevice({ tts: { url: url.trim() } });
            void check(url.trim());
          }}
        >
          <label className="block text-sm font-medium text-ink-2">
            Voice service address
            <input className="field mt-1.5" value={url} onChange={(e) => setUrl(e.target.value)} data-testid="tts-url" />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className={`text-sm ${tone}`} data-testid="tts-health">
              {status}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-outline"
                disabled={!!busy}
                onClick={async () => {
                  setBusy('speaking');
                  await say(getPack(lang).messages.totalIs('450'));
                  setBusy('');
                }}
              >
                <Volume2 size={16} aria-hidden /> Try it
              </button>
              <button type="submit" className="btn btn-outline" disabled={!!busy}>
                <RefreshCw size={16} aria-hidden /> Save and check
              </button>
            </div>
          </div>
          {voice.demo && (
            <p className="text-xs text-ink-3" data-testid="tts-credit">
              {DEMO_CREDIT} Hackathon demo only: this voice is not part of a commercial release.
            </p>
          )}
          <p className="text-xs text-ink-3">Start it with the command in services/voice/README.md. Nothing leaves this computer.</p>
        </form>
      )}
    </div>
  );
}
