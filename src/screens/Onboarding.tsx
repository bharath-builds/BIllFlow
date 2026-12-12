import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Mail, Mic, Sparkles, Square, Volume2 } from 'lucide-react';
import { Landing } from './Landing';
import { Toggle } from '../components/ui';
import { createShop, resendConfirmation, sendPasswordReset, signIn, signUp, useCloud } from '../cloud/sync';
import { normalizePhone } from '../domain/reminders';
import { startDemoShop, useStore } from '../state/store';
import { navigate } from '../state/router';
import type { CurrencyCode, Lang, ShopCategory } from '../types';
import { BUSINESS_PROFILES, profileOf } from '../data/businesses';
import { BUSINESSES, businessOf } from '../domain/business';
import { CURRENCIES, CURRENCY_ORDER, getCurrencyMeta } from '../utils/money';
import { LANGUAGE_ORDER, LANGUAGES, getPack } from '../voice/languages';
import { listen, recognitionSupported, requestMicPermission, type ListenSession } from '../voice/recognition';
import { toSpeechText } from '../voice/speechText';
import { hasVoiceFor, speak, stopSpeaking, synthesisSupported, voiceKind, voicesReady } from '../voice/synthesis';

/**
 * First-run journey: Landing page → Account → Language → Shop setup → workspace.
 * Product catalogue, assistant introduction and the guided first bill are
 * added in later phases. Progress is kept on the phone so a closed app resumes.
 */

type Step = 'welcome' | 'account' | 'language' | 'shop';

/** Four kinds of shop, each with its own vocabulary, units and sample shop. */
const CATEGORIES: { id: ShopCategory; label: string }[] = BUSINESSES.map((b) => ({ id: BUSINESS_PROFILES[b].category, label: BUSINESS_PROFILES[b].label }));

interface Form {
  shopName: string;
  category: ShopCategory | null;
  ownerName: string;
  currency: CurrencyCode;
  address: string;
  contactPhone: string;
  contactEmail: string;
}

interface Progress {
  step: Step;
  lang: Lang;
  form: Form;
  /** Try Demo: the same setup screens, prefilled, ending in the demo shop. Never saved, so a reload starts at the welcome page. */
  demo?: boolean;
}

const PROGRESS_KEY = 'billflow:onboarding';
const emptyForm: Form = { shopName: '', category: null, ownerName: '', currency: 'INR', address: '', contactPhone: '', contactEmail: '' };

/** The demo shop's details, filled in for the walkthrough. */
export const DEMO_FORM: Form = { ...BUSINESS_PROFILES.grocery.demoShop, category: 'grocery', currency: 'INR' };

function loadProgress(lang: Lang): Progress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Progress;
      if (p && p.form && LANGUAGE_ORDER.includes(p.lang) && !p.demo) return { ...p, form: { ...emptyForm, ...p.form } };
    }
  } catch {
    /* start fresh */
  }
  return { step: 'welcome', lang, form: emptyForm };
}

function saveProgress(p: Progress | null) {
  if (p?.demo) return;
  try {
    if (p) localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
    else localStorage.removeItem(PROGRESS_KEY);
  } catch {
    /* not critical */
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Onboarding() {
  const settings = useStore((s) => s.data.settings);
  const scope = useStore((s) => s.scope);
  const cloud = useCloud();
  const accounts = cloud.status !== 'unconfigured';
  const signedIn = Boolean(cloud.email);
  const [progress, setProgress] = useState<Progress>(() => loadProgress(settings.lang));
  const [speakReplies, setSpeakReplies] = useState(settings.speak);
  const { step, lang, form } = progress;

  const update = (patch: Partial<Progress>) =>
    setProgress((p) => {
      const next = { ...p, ...patch };
      saveProgress(next);
      return next;
    });
  const setForm = (patch: Partial<Form>) => update({ form: { ...form, ...patch } });
  const go = (s: Step) => update({ step: s });

  // After signing in: an account that already has a shop opens it; a new account continues setup.
  useEffect(() => {
    if (step !== 'account') return;
    if (cloud.status === 'no_shop') {
      // Defer to avoid a synchronous state update inside the effect body.
      queueMicrotask(() =>
        setProgress((p) => {
          const next: Progress = { ...p, step: 'language', form: { ...p.form, ownerName: p.form.ownerName || cloud.fullName || '', contactEmail: p.form.contactEmail || cloud.email || '' } };
          saveProgress(next);
          return next;
        }),
      );
    } else if (cloud.shopId && scope === cloud.shopId) {
      saveProgress(null);
      navigate('');
    }
  }, [step, cloud.status, cloud.shopId, cloud.fullName, cloud.email, scope]);

  // Each setup screen starts at the top (the landing page may have been scrolled).
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [step]);

  const hasOwnShop = scope !== 'demo' || Boolean(cloud.shopId);

  const startSetup = () => {
    // Coming from a demo walkthrough: start the real setup with a clean form.
    const base = progress.demo ? emptyForm : form;
    if (progress.demo) update({ demo: false, form: base });
    if (accounts && !signedIn) return go('account');
    update({ step: 'language', demo: false, form: { ...base, ownerName: base.ownerName || cloud.fullName || '', contactEmail: base.contactEmail || cloud.email || '' } });
  };

  // Try Demo walks the same setup screens, all filled in. Nothing changes until the shop step is confirmed.
  const tryDemo = () => {
    setSpeakReplies(true);
    setProgress({ step: 'language', lang: settings.lang, form: DEMO_FORM, demo: true });
  };
  const demo = Boolean(progress.demo);

  if (step === 'welcome')
    return (
      <Landing
        onboarded={settings.onboarded}
        hasOwnShop={hasOwnShop}
        accounts={accounts}
        signedIn={signedIn}
        onDemo={tryDemo}
        onSetup={startSetup}
        onSignIn={() => go('account')}
      />
    );

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 pt-10 pb-4">
      {step === 'account' ? (
        <AccountStep onBack={() => go('welcome')} />
      ) : step === 'language' ? (
        <LanguageStep demo={demo} lang={lang} onChange={(l) => update({ lang: l })} onBack={() => go('welcome')} onNext={() => go('shop')} />
      ) : (
        <ShopStep
          demo={demo}
          lang={lang}
          form={form}
          setForm={setForm}
          speak={speakReplies}
          setSpeak={setSpeakReplies}
          onBack={() => go('language')}
          onDone={async () => {
            const meta = getCurrencyMeta(form.currency);
            const cleanPhone = normalizePhone(form.contactPhone, meta.region);
            if (demo) {
              startDemoShop({
                shopName: form.shopName.trim(),
                lang,
                speak: speakReplies,
                onboarded: true,
                demoMode: true,
                category: form.category ?? 'grocery',
                ownerName: form.ownerName.trim(),
                currency: form.currency,
                diasporaRegion: meta.region,
                address: form.address.trim() || null,
                contactPhone: cleanPhone,
                contactEmail: form.contactEmail.trim() || null,
              });
              setProgress({ step: 'welcome', lang, form: emptyForm });
              navigate('setup');
              return null;
            }
            const err = await createShop({
              shopName: form.shopName.trim(),
              category: form.category ?? 'general',
              ownerName: form.ownerName.trim(),
              address: form.address.trim() || null,
              contactPhone: cleanPhone,
              contactEmail: form.contactEmail.trim() || null,
              lang,
              speak: speakReplies,
              currency: form.currency,
              diasporaRegion: meta.region,
            });
            if (!err) {
              saveProgress(null);
              navigate('setup');
            }
            return err;
          }}
        />
      )}
    </main>
  );
}

// ------------------------------------------------------------------ pieces

/** "Step n of 3" with its bar, shared by every setup screen; also names the browser tab. */
export function StepProgress({ index, title, onBack }: { index: number; title: string; onBack?: () => void }) {
  useEffect(() => {
    const previous = document.title;
    document.title = `Step ${index} of 3 · ${title} — BillFlow`;
    return () => {
      document.title = previous;
    };
  }, [index, title]);
  return (
    <>
      <div className="flex min-h-12 items-center justify-between">
        {onBack ? (
          <button type="button" className="icon-btn -ml-2" onClick={onBack} aria-label="Back">
            <ArrowLeft size={20} aria-hidden />
          </button>
        ) : (
          <span />
        )}
        <p className="text-sm text-ink-3">Step {index} of 3</p>
      </div>
      <div className="mt-3 flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={index} aria-label={`Setup step ${index} of 3`}>
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i <= index ? 'bg-emerald' : 'bg-line'}`} />
        ))}
      </div>
    </>
  );
}

function StepHeader({ index, title, subtitle, onBack, demo = false }: { index: number; title: string; subtitle?: string; onBack: () => void; demo?: boolean }) {
  return (
    <header>
      {demo && <DemoNote />}
      <StepProgress index={index} title={title} onBack={onBack} />
      <h1 className="mt-6 font-serif text-[2.1rem] leading-[1.1] text-ink">{title}</h1>
      {subtitle && <p className="mt-2 text-[1.02rem] text-ink-2">{subtitle}</p>}
    </header>
  );
}

function AccountStep({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [resetSent, setResetSent] = useState<string | null>(null);

  const forgot = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) return setError('Enter your email above first, then tap “Forgot password?”.');
    setBusy(true);
    const err = await sendPasswordReset(cleanEmail);
    setBusy(false);
    if (err) setError(err);
    else setResetSent(cleanEmail);
  };

  const submit = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) return setError('Enter a valid email address.');
    if (mode === 'create') {
      if (fullName.trim().length < 2) return setError('Enter your full name.');
      if (password.length < 8) return setError('Use at least 8 characters for the password.');
    }
    setBusy(true);
    if (mode === 'create') {
      const r = await signUp(fullName.trim(), cleanEmail, password);
      if (r.error) setError(r.error);
      else if (r.confirmEmail) setSentTo(cleanEmail);
    } else {
      const err = await signIn(cleanEmail, password);
      if (err) setError(err);
    }
    setBusy(false);
  };

  if (sentTo) {
    return (
      <>
        <StepHeader index={1} title="Check your email" subtitle={`We sent a confirmation link to ${sentTo}. Open it, then come back and sign in.`} onBack={() => setSentTo(null)} />
        <div className="mt-8 flex items-start gap-3 rounded-[1.25rem] border border-line bg-paper p-5">
          <Mail size={22} className="mt-0.5 shrink-0 text-emerald" aria-hidden />
          <p className="text-sm text-ink-2">The email can take a minute. Check the spam folder too. Your account is created only after you confirm.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary mt-6 w-full"
          onClick={() => {
            setMode('signin');
            setPassword('');
            setSentTo(null);
          }}
          data-testid="confirmed-sign-in"
        >
          I’ve confirmed — sign in
        </button>
        <button
          type="button"
          className="btn btn-quiet mt-2 w-full"
          disabled={resent}
          onClick={async () => {
            const err = await resendConfirmation(sentTo);
            setResent(!err);
            setError(err);
          }}
        >
          {resent ? 'Sent again' : 'Send the email again'}
        </button>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      </>
    );
  }

  return (
    <>
      <StepHeader
        index={1}
        title={mode === 'create' ? 'Create your account' : 'Welcome back'}
        subtitle={mode === 'create' ? 'Your account keeps your shop safe and lets you use it on another phone.' : 'Sign in to open your shop.'}
        onBack={onBack}
      />
      <div className="mt-6 grid grid-cols-2 gap-1 rounded-full border border-line bg-paper p-1" role="tablist">
        {(['create', 'signin'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={`min-h-11 rounded-full text-sm font-medium ${mode === m ? 'bg-emerald text-white' : 'text-ink-2'}`}
            onClick={() => (setMode(m), setError(null))}
          >
            {m === 'create' ? 'New account' : 'Sign in'}
          </button>
        ))}
      </div>
      <form className="mt-6 space-y-4" onSubmit={(e) => (e.preventDefault(), void submit())} noValidate>
        {mode === 'create' && (
          <Field id="acc-name" label="Full name">
            <input id="acc-name" className="field" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={80} />
          </Field>
        )}
        <Field id="acc-email" label="Email" hint="Sign-in by mobile number needs a paid SMS service, so it is not available yet.">
          <input id="acc-email" className="field" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field id="acc-password" label="Password">
          <div className="relative">
            <input
              id="acc-password"
              className="field pr-14"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="icon-btn absolute top-1/2 right-1 h-11 w-11 -translate-y-1/2"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
            </button>
          </div>
          {mode === 'signin' && (
            <button type="button" className="link-quiet mt-1.5 min-h-11 text-sm" onClick={() => void forgot()} disabled={busy} data-testid="forgot-password">
              Forgot password?
            </button>
          )}
          {resetSent && (
            <p className="mt-1.5 text-sm text-emerald" role="status">
              If an account exists for {resetSent}, a reset link is on its way. Open it on this device to set a new password.
            </p>
          )}
          {mode === 'create' && (
            <p className={`mt-1.5 flex items-center gap-1.5 text-xs ${password.length >= 8 ? 'text-emerald' : 'text-ink-3'}`} aria-live="polite">
              <Check size={14} className={password.length >= 8 ? '' : 'opacity-30'} aria-hidden /> At least 8 characters
            </p>
          )}
        </Field>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={busy} data-testid="account-submit">
          {busy ? 'Please wait…' : mode === 'create' ? 'Create account' : 'Sign in'} <ArrowRight size={18} aria-hidden />
        </button>
      </form>
    </>
  );
}

function LanguageStep({ demo = false, lang, onChange, onBack, onNext }: { demo?: boolean; lang: Lang; onChange: (l: Lang) => void; onBack: () => void; onNext: () => void }) {
  const [voices, setVoices] = useState<Record<string, boolean> | null>(null);
  const [playing, setPlaying] = useState<Lang | null>(null);

  useEffect(() => {
    let live = true;
    void voicesReady().then(() => {
      if (live) setVoices(Object.fromEntries(LANGUAGE_ORDER.map((c) => [c, synthesisSupported() && hasVoiceFor(LANGUAGES[c].speechLocale)])));
    });
    return () => {
      live = false;
      stopSpeaking();
    };
  }, []);

  const preview = async (code: Lang) => {
    if (playing === code) {
      stopSpeaking();
      return setPlaying(null);
    }
    const pack = getPack(code);
    setPlaying(code);
    await speak(toSpeechText(`${pack.ui.greeting.morning}. ${pack.messages.totalIs('120')}`, code), pack.speechLocale);
    setPlaying((p) => (p === code ? null : p));
  };

  return (
    <>
      <StepHeader
        demo={demo}
        index={demo ? 1 : 2}
        title="Which language will you speak?"
        subtitle="Tap a language, and tap the speaker to hear the assistant’s voice on this phone."
        onBack={onBack}
      />
      <div className="mt-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Language">
        {LANGUAGE_ORDER.map((code) => {
          const selected = lang === code;
          const hasVoice = voices?.[code];
          return (
            <div
              key={code}
              className={`relative flex rounded-[1.25rem] border p-4 transition-colors ${selected ? 'border-emerald bg-emerald-wash' : 'border-line bg-paper hover:border-line-strong'}`}
            >
              <button type="button" role="radio" aria-checked={selected} onClick={() => onChange(code)} className="block w-full pr-8 text-left" data-testid={`lang-${code}`}>
                <span className="block text-[1.35rem] leading-tight text-ink" lang={code}>
                  {LANGUAGES[code].nativeLabel}
                </span>
                <span className="mt-0.5 block text-sm text-ink-3">{LANGUAGES[code].label}</span>
                <span className="mt-2 block text-xs text-ink-3">{voices === null ? ' ' : hasVoice ? (voiceKind(LANGUAGES[code].speechLocale) === 'related' ? 'Voice available (Hindi voice)' : 'Voice available') : 'No voice on this phone — replies show as text'}</span>
              </button>
              {hasVoice && (
                <button
                  type="button"
                  className="icon-btn absolute top-2 right-2 h-11 w-11"
                  onClick={() => void preview(code)}
                  aria-label={playing === code ? `Stop ${LANGUAGES[code].label} preview` : `Hear ${LANGUAGES[code].label} voice`}
                >
                  {playing === code ? <Square size={16} aria-hidden /> : <Volume2 size={18} aria-hidden />}
                </button>
              )}
              {selected && <Check size={18} className="absolute right-4 bottom-4 text-emerald" aria-hidden />}
            </div>
          );
        })}
      </div>
      <div className="sticky-cta mt-4">
        <button type="button" className="btn btn-primary min-h-14 w-full text-[1.05rem]" onClick={onNext} data-testid="language-next">
          Continue <ArrowRight size={18} aria-hidden />
        </button>
      </div>
    </>
  );
}

function ShopStep(props: {
  demo?: boolean;
  lang: Lang;
  form: Form;
  setForm: (f: Partial<Form>) => void;
  speak: boolean;
  setSpeak: (v: boolean) => void;
  onBack: () => void;
  onDone: () => Promise<string | null>;
}) {
  const { form, setForm, lang } = props;
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [mic, setMic] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>(recognitionSupported() ? 'idle' : 'unsupported');
  const meta = getCurrencyMeta(form.currency);

  const validate = () => {
    const e: Partial<Record<keyof Form, string>> = {};
    const name = form.shopName.trim();
    if (name.length < 2 || name.length > 60) e.shopName = 'Enter the shop name (2–60 letters).';
    if (!form.category) e.category = 'Choose what kind of shop this is.';
    if (form.ownerName.trim().length < 2) e.ownerName = 'Enter the owner’s name.';
    if (form.contactPhone.trim() && !normalizePhone(form.contactPhone, meta.region)) {
      e.contactPhone = meta.region === 'IN' ? 'Enter a valid 10-digit mobile number.' : 'Enter a valid phone number with country code.';
    }
    if (form.contactEmail.trim() && !EMAIL_RE.test(form.contactEmail.trim())) e.contactEmail = 'Enter a valid email address.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    setSubmitError(null);
    if (!validate()) return;
    setBusy(true);
    const err = await props.onDone();
    setBusy(false);
    if (err) setSubmitError(err);
  };

  return (
    <>
      <StepHeader
        demo={props.demo}
        index={props.demo ? 2 : 3}
        title="Tell us about your shop"
        subtitle={props.demo ? 'A sample shop, filled in for you. Pick Clothing, Medical or Other to try that kind of shop, or just continue.' : 'Type, or tap the mic and say it. Only the first three are needed.'}
        onBack={props.onBack}
      />
      <form className="mt-6 space-y-5" onSubmit={(e) => (e.preventDefault(), void submit())} noValidate>
        <Field id="shop-name" label="Shop name" error={errors.shopName}>
          <VoiceInput id="shop-name" lang={lang} value={form.shopName} onChange={(v) => setForm({ shopName: v })} maxLength={60} />
        </Field>

        <fieldset>
          <legend className="text-sm font-medium text-ink-2">Type of shop</legend>
          <div className="mt-2 flex flex-wrap gap-2" data-testid="shop-category">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip"
                aria-pressed={form.category === c.id}
                // Try Demo: each kind of shop opens its own sample shop, so its details change with it.
                onClick={() => setForm(props.demo ? { ...profileOf(businessOf(c.id)).demoShop, category: c.id } : { category: c.id })}
              >
                {c.label}
              </button>
            ))}
          </div>
          {form.category && (
            <p className="mt-2 text-sm text-ink-3" data-testid="shop-category-knows">
              The assistant understands: {profileOf(businessOf(form.category)).knows}
            </p>
          )}
          {errors.category && <p className="mt-1.5 text-sm text-danger">{errors.category}</p>}
        </fieldset>

        <Field id="owner-name" label="Owner’s name" error={errors.ownerName}>
          <VoiceInput id="owner-name" lang={lang} value={form.ownerName} onChange={(v) => setForm({ ownerName: v })} maxLength={80} autoComplete="name" />
        </Field>

        <div>
          <label htmlFor="shop-currency" className="text-sm font-medium text-ink-2">
            Region & currency
          </label>
          <select
            id="shop-currency"
            className="field mt-1.5"
            value={form.currency}
            onChange={(e) => setForm({ currency: e.target.value as CurrencyCode })}
            data-testid="shop-currency"
          >
            {CURRENCY_ORDER.map((code) => {
              const c = CURRENCIES[code];
              return (
                <option key={code} value={code}>
                  {c.regionLabel} — {c.symbol.trim()} {c.label}
                </option>
              );
            })}
          </select>
          <p className="mt-1 text-xs text-ink-3">Supports India and Indian diaspora stores abroad; you can change this anytime in Settings.</p>
        </div>

        <Field id="shop-address" label="Address (optional)">
          <VoiceInput id="shop-address" lang={lang} value={form.address} onChange={(v) => setForm({ address: v })} maxLength={200} autoComplete="street-address" />
        </Field>
        <Field id="shop-phone" label="Shop phone (optional)" error={errors.contactPhone}>
          <input id="shop-phone" className="field" type="tel" inputMode="tel" autoComplete="tel" placeholder={meta.phonePlaceholder} value={form.contactPhone} onChange={(e) => setForm({ contactPhone: e.target.value })} />
        </Field>
        <Field id="shop-email" label="Shop email (optional)" error={errors.contactEmail}>
          <input id="shop-email" className="field" type="email" inputMode="email" value={form.contactEmail} onChange={(e) => setForm({ contactEmail: e.target.value })} />
        </Field>

        <div className="divide-y divide-line rounded-[1.25rem] border border-line bg-paper px-5">
          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="font-medium text-ink">Microphone</p>
              <p className="text-sm text-ink-3">
                {mic === 'granted' ? 'Ready.' : mic === 'denied' ? 'Blocked. You can still type everything.' : mic === 'unsupported' ? 'Voice input is not available in this browser.' : 'Optional — you can allow it later.'}
              </p>
            </div>
            {mic === 'granted' ? (
              <span className="flex items-center gap-1 text-sm font-medium text-emerald">
                <Check size={18} aria-hidden /> On
              </span>
            ) : (
              <button type="button" className="btn btn-outline min-h-11 shrink-0" onClick={async () => setMic(await requestMicPermission())} disabled={mic === 'unsupported'}>
                <Mic size={18} aria-hidden /> Enable
              </button>
            )}
          </div>
          <Toggle id="onb-speak" checked={props.speak} onChange={props.setSpeak} label="Spoken replies" description="Read totals and balances aloud." />
        </div>

        {submitError && (
          <p className="text-sm text-danger" role="alert">
            {submitError}
          </p>
        )}
        <div className="sticky-cta">
          <button type="submit" className="btn btn-primary min-h-14 w-full text-[1.05rem]" disabled={busy} data-testid="shop-submit">
            {busy ? 'Setting up your shop…' : props.demo ? 'Continue to products' : 'Open my shop'} <ArrowRight size={18} aria-hidden />
          </button>
        </div>
      </form>
    </>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-ink-2">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error ? <p className="mt-1.5 text-sm text-danger">{error}</p> : hint ? <p className="mt-1 text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

/** A text field with a mic button that dictates into it in the chosen language. */
function VoiceInput(props: { id: string; lang: Lang; value: string; onChange: (v: string) => void; maxLength: number; autoComplete?: string }) {
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const session = useRef<ListenSession | null>(null);
  const supported = recognitionSupported();

  useEffect(() => () => session.current?.abort(), []);

  const toggle = () => {
    if (listening) {
      session.current?.stop();
      return;
    }
    setNote(null);
    setListening(true);
    const clean = (t: string) => t.replace(/[.।]+$/u, '').trim().slice(0, props.maxLength);
    session.current = listen(getPack(props.lang).speechLocale, {
      onInterim: (t) => props.onChange(clean(t)),
      onFinal: (t) => props.onChange(clean(t)),
      onError: (code) => {
        setListening(false);
        if (code === 'not-allowed') setNote('Microphone is blocked. Please type instead.');
        else if (code === 'network') setNote('Voice needs internet in this browser. Please type instead.');
        else if (code !== 'aborted' && code !== 'no-speech') setNote('Could not hear that. Please try again or type.');
      },
      onEnd: () => {
        setListening(false);
        session.current = null;
      },
    });
  };

  return (
    <>
      <div className="flex gap-2">
        <input
          id={props.id}
          className="field"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          maxLength={props.maxLength}
          autoComplete={props.autoComplete}
          lang={props.lang}
        />
        {supported && (
          <button
            type="button"
            className={`icon-btn shrink-0 ${listening ? 'bg-emerald text-white' : ''}`}
            onClick={toggle}
            aria-pressed={listening}
            aria-label={listening ? 'Stop listening' : 'Say it'}
          >
            {listening ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}
          </button>
        )}
      </div>
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </>
  );
}

/** Shown on every Try Demo setup screen. */
export function DemoNote() {
  return (
    <p className="mb-5 flex items-center gap-2 rounded-full border border-amber/20 bg-amber-tint px-4 py-2 text-sm text-ink" data-testid="demo-setup-note">
      <Sparkles size={16} className="shrink-0 text-amber" aria-hidden />
      Demo shop — everything is filled in. Just tap continue.
    </p>
  );
}
