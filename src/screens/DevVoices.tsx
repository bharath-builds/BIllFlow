import { useEffect, useMemo, useRef, useState } from 'react';
import { LANGUAGE_ORDER, getPack } from '../voice/languages';
import { toSpokenText } from '../voice/spoken';
import { toSpeechText } from '../voice/speechText';
import type { Lang } from '../types';

/**
 * Developer-only listening comparison (#/dev/voices). Every candidate voice
 * reads the same sentences, the app's real replies (services/voice/scripts/tools/make_samples.py).
 * The owner listens and scores; scores stay in this browser and can be
 * exported. Nothing here chooses the app's voice.
 */

interface Sample { sentence: string; file: string; synth_ms: number; audio_s: number; rtf: number | null; heard?: string }
interface VoiceEntry { id: string; engine: string; lang: Lang; gender: string; licence: string; production: boolean; note?: string; samples: Sample[] }
interface Manifest { voices: VoiceEntry[]; sentences: Record<Lang, { id: string; written: string; spoken: string }[]> }
type Scores = Record<string, { natural?: number; numbers?: number; note?: string }>;

const SCORES_KEY = 'billflow:dev:voice-scores';
const DEFAULT_URL = 'http://127.0.0.1:8765';

export function DevVoices() {
  const [url, setUrl] = useState(() => localStorage.getItem('billflow:dev:voice-url') ?? DEFAULT_URL);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>('hi');
  const [blind, setBlind] = useState(true);
  const [scores, setScores] = useState<Scores>(() => JSON.parse(localStorage.getItem(SCORES_KEY) ?? '{}'));
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let live = true;
    setError(null);
    fetch(`${url}/samples/manifest.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((m: Manifest) => live && setManifest(m))
      .catch(() => live && setError(`No samples at ${url}. Start the voice service and run scripts/tools/make_samples.py (see services/voice/README.md).`));
    return () => {
      live = false;
    };
  }, [url]);

  const voices = useMemo(() => {
    const v = (manifest?.voices ?? []).filter((x) => x.lang === lang);
    // Blind: a fixed shuffle per language, labels hidden until revealed.
    return blind ? [...v].sort((a, b) => hash(a.id + lang) - hash(b.id + lang)) : v;
  }, [manifest, lang, blind]);

  const play = (file: string) => {
    audio.current?.pause();
    audio.current = new Audio(`${url}/samples/${file}`);
    void audio.current.play();
  };

  const score = (voice: string, k: 'natural' | 'numbers', v: number) => {
    const key = `${lang}|${voice}`;
    const next = { ...scores, [key]: { ...scores[key], [k]: v } };
    setScores(next);
    localStorage.setItem(SCORES_KEY, JSON.stringify(next));
  };

  const exportScores = () => {
    const blob = new Blob([JSON.stringify({ scoredAt: new Date().toISOString(), scores }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'voice-scores.json';
    a.click();
  };

  const sentences = manifest?.sentences[lang] ?? [];

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-4">
        <p className="text-sm text-ink-3">Developer tools</p>
        <h1 className="text-2xl font-semibold text-ink">Voice listening comparison</h1>
        <p className="mt-1 text-sm text-ink-2">
          Every voice reads the same sentences: the app’s own replies, with numbers already turned into words. Score what you hear; scores stay in this browser.
        </p>
      </header>

      <section className="card mb-4 grid gap-3 p-4 md:grid-cols-[1fr_auto_auto]">
        <label className="text-sm text-ink-2">
          Voice service
          <input
            className="field mt-1"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              localStorage.setItem('billflow:dev:voice-url', e.target.value);
            }}
          />
        </label>
        <label className="text-sm text-ink-2">
          Language
          <select className="field mt-1" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {LANGUAGE_ORDER.map((l) => (
              <option key={l} value={l}>
                {getPack(l).nativeLabel}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm text-ink-2">
          <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} /> Blind (hide names)
        </label>
      </section>

      {error && <p className="card p-4 text-sm text-amber" role="status">{error}</p>}
      {manifest && !voices.length && <p className="card p-4 text-sm text-ink-2">No candidate voice for this language yet.</p>}

      {voices.length > 0 && (
        <section className="card overflow-x-auto p-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-ink-3">
                <th className="py-2 pr-3 font-medium">Sentence</th>
                {voices.map((v, i) => (
                  <th key={v.id} className="px-2 py-2 font-medium">
                    {blind ? `Voice ${String.fromCharCode(65 + i)}` : v.id}
                    {!blind && <div className="text-xs font-normal">{v.engine} · {v.gender} · {v.licence}{v.production ? '' : ' · not for production'}</div>}
                    {!blind && v.note && <div className="text-xs font-normal text-amber">{v.note}</div>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sentences.map((s) => (
                <tr key={s.id} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    <div className="text-ink">{s.written}</div>
                    <div className="text-xs text-ink-3">{s.spoken}</div>
                  </td>
                  {voices.map((v) => {
                    const smp = v.samples.find((x) => x.sentence === s.id);
                    return (
                      <td key={v.id} className="px-2 py-2">
                        {smp ? (
                          <button type="button" className="btn btn-outline min-h-9 px-3" onClick={() => play(smp.file)} aria-label={`Play ${s.id}`}>
                            ▶ {smp.audio_s}s
                          </button>
                        ) : (
                          '—'
                        )}
                        {smp && !blind && <div className="mt-1 text-xs text-ink-3">{smp.synth_ms} ms · RTF {smp.rtf}</div>}
                        {smp?.heard && !blind && <div className="mt-1 max-w-48 text-xs text-ink-3" title="Whisper's transcript of this sample: a machine check, not a score">heard: {smp.heard}</div>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {(['natural', 'numbers'] as const).map((k) => (
                <tr key={k} className="border-t border-line">
                  <td className="py-2 pr-3 font-medium text-ink">{k === 'natural' ? 'Sounds natural, warm (1–5)' : 'Numbers and names right (1–5)'}</td>
                  {voices.map((v) => (
                    <td key={v.id} className="px-2 py-2">
                      <select className="field min-h-9" value={scores[`${lang}|${v.id}`]?.[k] ?? ''} onChange={(e) => score(v.id, k, Number(e.target.value))}>
                        <option value="">–</option>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn btn-outline" onClick={() => setBlind(false)}>
              Reveal names
            </button>
            <button type="button" className="btn btn-outline" onClick={exportScores}>
              Export my scores
            </button>
          </div>
        </section>
      )}

      <LiveTry url={url} lang={lang} voices={voices.filter((v) => v.production)} blind={blind} />
    </div>
  );
}

/** Type a reply and hear a production voice say it, through the same number-to-words step as the app. */
function LiveTry({ url, lang, voices, blind }: { url: string; lang: Lang; voices: VoiceEntry[]; blind: boolean }) {
  const [text, setText] = useState('Total ₹1,25,000. Ramesh ka ₹15 baaki hai.');
  const [voice, setVoice] = useState('');
  const [info, setInfo] = useState('');
  if (!voices.length) return null;
  const chosen = voice || voices[0].id;
  const run = async () => {
    const spoken = toSpeechText(toSpokenText(text, lang), lang);
    const t = performance.now();
    const r = await fetch(`${url}/synth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: spoken, lang, voice: chosen }) });
    if (!r.ok) return setInfo(`The service answered ${r.status}.`);
    const blob = await r.blob();
    setInfo(`“${spoken}” — first sound after ${Math.round(performance.now() - t)} ms (synthesis ${r.headers.get('X-Synth-Ms')} ms for ${r.headers.get('X-Audio-S')} s)`);
    void new Audio(URL.createObjectURL(blob)).play();
  };
  return (
    <section className="card mt-4 space-y-3 p-4">
      <h2 className="font-semibold text-ink">Try any sentence</h2>
      <textarea className="field" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <select className="field max-w-xs" value={chosen} onChange={(e) => setVoice(e.target.value)}>
          {voices.map((v, i) => (
            <option key={v.id} value={v.id}>
              {blind ? `Voice ${String.fromCharCode(65 + i)}` : v.id}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-primary" onClick={() => void run()}>
          Speak
        </button>
      </div>
      {info && <p className="text-xs text-ink-3">{info}</p>}
    </section>
  );
}

function hash(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
