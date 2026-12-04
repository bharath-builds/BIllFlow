import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Mic, Sparkles } from 'lucide-react';
import { Wordmark } from '../components/Wordmark';
import { Toggle } from '../components/ui';
import { finishOnboarding, useStore } from '../state/store';
import { navigate } from '../state/router';
import type { Lang } from '../types';
import { LANGUAGE_ORDER, LANGUAGES } from '../voice/languages';
import { recognitionSupported, requestMicPermission } from '../voice/recognition';

/** Under 30 seconds: shop name, language, microphone, spoken replies. Every step is optional. */
export function Onboarding() {
  const settings = useStore((s) => s.data.settings);
  const [shopName, setShopName] = useState(settings.shopName);
  const [lang, setLang] = useState<Lang>(settings.lang);
  const [speak, setSpeak] = useState(settings.speak);
  const [mic, setMic] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>(recognitionSupported() ? 'idle' : 'unsupported');

  const enableMic = async () => setMic(await requestMicPermission());

  const finish = (demo: boolean) => {
    finishOnboarding({ shopName: shopName.trim() || settings.shopName, lang, speak, demoMode: demo });
    navigate(demo ? '' : 'billing');
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 pt-12 pb-10">
      {settings.onboarded && (
        <div className="mb-6">
          <a
            href="#/"
            data-testid="back-to-shop"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-paper px-4 text-sm font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
          >
            <ArrowLeft size={16} aria-hidden /> Back to shop
          </a>
        </div>
      )}
      <Wordmark size="lg" />
      <p className="mt-6 font-serif text-[2.4rem] leading-[1.08] text-ink">
        Speak. Bill. <span className="italic text-emerald">Done.</span>
      </p>
      <p className="mt-3 max-w-md text-[1.05rem] text-ink-2">
        Make bills, keep udhaar and check today’s sales by talking — in your own language. No typing, no accounts, no API keys.
      </p>

      <button type="button" className="btn btn-primary mt-8 min-h-14 w-full text-[1.05rem]" onClick={() => finish(true)} data-testid="try-demo">
        <Sparkles size={20} aria-hidden /> Try Demo
      </button>
      <p className="mt-2 text-center text-sm text-ink-3">Opens a sample shop with a guided walkthrough. Works without a microphone.</p>

      <div className="my-8 flex items-center gap-4 text-sm text-ink-3">
        <span className="h-px flex-1 bg-line" /> or set up your shop <span className="h-px flex-1 bg-line" />
      </div>

      <label htmlFor="shop-name" className="text-sm font-medium text-ink-2">
        Shop name
      </label>
      <input id="shop-name" className="field mt-1.5" value={shopName} onChange={(e) => setShopName(e.target.value)} maxLength={40} />

      <fieldset className="mt-6">
        <legend className="text-sm font-medium text-ink-2">Language you will speak</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {LANGUAGE_ORDER.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border px-2 transition-colors ${
                lang === code ? 'border-emerald bg-emerald-wash text-emerald-deep' : 'border-line bg-paper text-ink-2 hover:border-line-strong'
              }`}
            >
              <span className="text-[1.05rem] text-ink" lang={code}>
                {LANGUAGES[code].nativeLabel}
              </span>
              <span className="text-xs text-ink-3">{LANGUAGES[code].label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 divide-y divide-line rounded-[1.25rem] border border-line bg-paper px-5">
        <div className="flex items-center justify-between gap-4 py-3">
          <div>
            <p className="font-medium text-ink">Microphone</p>
            <p className="text-sm text-ink-3">
              {mic === 'granted'
                ? 'Ready. Audio is only used while you hold a conversation.'
                : mic === 'denied'
                  ? 'Blocked. You can still type every command.'
                  : mic === 'unsupported'
                    ? 'Voice input is not available in this browser. Typing works.'
                    : 'Optional — you can allow it later.'}
            </p>
          </div>
          {mic === 'granted' ? (
            <span className="flex items-center gap-1 text-sm font-medium text-emerald">
              <Check size={18} aria-hidden /> On
            </span>
          ) : (
            <button type="button" className="btn btn-outline min-h-11 shrink-0" onClick={enableMic} disabled={mic === 'unsupported'}>
              <Mic size={18} aria-hidden /> Enable
            </button>
          )}
        </div>
        <Toggle id="onb-speak" checked={speak} onChange={setSpeak} label="Spoken replies" description="Read totals and balances aloud." />
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row-reverse">
        <button type="button" className="btn btn-primary flex-1" onClick={() => finish(false)}>
          Start billing <ArrowRight size={18} aria-hidden />
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => finish(false)}>
          Skip for now
        </button>
      </div>
    </main>
  );
}
