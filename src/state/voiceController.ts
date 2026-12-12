import { haptic } from '../utils/haptic';
import { getPack } from '../voice/languages';
import { listen, recognitionSupported, type ListenSession, type RecognitionErrorCode } from '../voice/recognition';
import { speak, stopSpeaking } from '../voice/synthesis';
import { speakNatural } from '../voice/naturalVoice';
import { toSpeechText } from '../voice/speechText';
import { toSpokenText } from '../voice/spoken';
import type { CommandResult, Lang } from '../types';
import { getDevice, setSttHealth, usesNaturalVoice } from '../assistant/device';
import { vocabularyPrompt, whisperListen, whisperReachable } from '../voice/whisper';
import { INDIC_STT_LANGS, indicListen, indicSttReachable } from '../voice/indicStt';
import type { ListenHandlers } from '../voice/recognition';
import { turns } from './turns';
import { watchForBargeIn } from '../voice/bargeIn';
import { bestHeard, getState, openAssistant, setVoice, subscribe, submitText, submitTextAssisted } from './store';
import { markFirstAudio, markSpeechEnd } from './metrics';
import { onAudioStart } from '../voice/audioStart';
import { voiceErrors } from '../voice/languages/turns';

// The reply's first sound closes the "speech end → first audio" measurement.
onAudioStart(() => markFirstAudio(getState().scope));

/**
 * Health answers are reused for a short while, so a turn does not wait on a check the turn
 * before already made: 30 s when the service answered, 5 s when it did not (it may be starting).
 */
const healthCache = new Map<string, { ok: boolean; at: number }>();
async function cachedReachable(key: string, check: () => Promise<boolean>): Promise<boolean> {
  const hit = healthCache.get(key);
  if (hit && Date.now() - hit.at < (hit.ok ? 30_000 : 5_000)) return hit.ok;
  const ok = await check();
  healthCache.set(key, { ok, at: Date.now() });
  return ok;
}
/** Forget cached health answers (after a failed turn, or from the stage check). */
export function resetVoiceHealth() {
  healthCache.clear();
  recentBrowserFailure = null;
}

/**
 * Orchestrates one voice turn: listen → parse/execute → speak → idle.
 * The recogniser is never open while the app is speaking, so it cannot hear
 * (and act on) the app's own voice. With hands-free listening (conversation
 * mode, on by default) the app listens again after each reply, and through
 * quiet moments, until a minute passes with nothing said or the shopkeeper
 * taps Stop; on a device that passed the
 * self-hearing test, a separate voice detector (not the recogniser) also
 * listens while the app speaks, and speech stops the app's voice (barge-in).
 */
let session: ListenSession | null = null;
/** True while a conversation (hands-free listening, started from the mic) is running. */
let conversing = false;
/** Hands-free listening stops after this long with nothing said. */
export const HANDS_FREE_IDLE_MS = 60_000;
/** When something was last heard (or the conversation started). */
let lastHeard = 0;
/** The shopkeeper tapped Stop during this listen: silence then ends hands-free listening instead of listening again. */
let stopTapped = false;
let listenId = 0;
type ListenTurn = { id: number; lang: Lang; scope: ReturnType<typeof getState>['scope'] };
let recentBrowserFailure: { lang: Lang; scope: ListenTurn['scope']; at: number; code: RecognitionErrorCode } | null = null;
const isCurrentListen = (turn: ListenTurn) => turn.id === listenId && turn.lang === getState().data.settings.lang && turn.scope === getState().scope;

// A recognizer's language cannot change mid-session. Discard the old session
// immediately when the shop or its speaking language changes.
let observedLang = getState().data.settings.lang;
let observedScope = getState().scope;
subscribe(() => {
  const state = getState();
  if (observedLang === state.data.settings.lang && observedScope === state.scope) return;
  observedLang = state.data.settings.lang;
  observedScope = state.scope;
  cancelVoice();
});

/** Voice errors in the shop's language (Hindi, English, Telugu written out; others in English). */
const errorText = (code: RecognitionErrorCode): string => voiceErrors(getState().data.settings.lang)[code];

function locale() {
  return getPack(getState().data.settings.lang).speechLocale;
}

/** Speak a reply with the shop's chosen voice and speed, in natural pronunciation. */
export async function say(message: string): Promise<boolean> {
  const { lang, voiceURI, speechRate } = getState().data.settings;
  // Amounts and quantities become words first, so no voice can misread a price.
  const text = toSpeechText(toSpokenText(message, lang), lang);
  const { tts } = getDevice().settings;
  if (usesNaturalVoice(lang, tts)) {
    const r = await speakNatural(text, { url: tts.url, lang, rate: speechRate });
    if (r.status === 'done') return true;
    if (r.status === 'stopped') return false;
    // The natural voice could not finish: the device voice says what is left, so nothing is lost.
    console.warn(`[voice] ${lang}: natural voice failed (${r.reason}); the device voice reads the rest.`);
    return speak(r.rest, locale(), { voiceURI, rate: speechRate });
  }
  return speak(text, locale(), { voiceURI, rate: speechRate });
}

/** Read a message aloud again on request (works even when auto-speak is off). */
export async function replay(message: string) {
  session?.abort();
  setVoice({ status: 'speaking' });
  await say(message);
  setVoice({ status: 'idle' });
}

/**
 * Speak a result (if enabled) while keeping the voice state honest.
 * `undefined` means the turn was superseded by a newer one, which owns the voice and the status.
 */
export async function respond(result: CommandResult | null | undefined) {
  if (result === undefined) return;
  if (!result) {
    conversing = false;
    setVoice({ status: 'idle' });
    return;
  }
  const settled = result.tone === 'question' || getState().ctx.pending ? 'clarify' : result.tone === 'error' ? 'error' : 'success';
  // Feel it before hearing it: a tick when something was done, a double buzz when it was not.
  if (settled === 'success') haptic(12);
  else if (settled === 'error') haptic([25, 60, 25]);
  const turn = turns.active?.id;
  if (getState().data.settings.speak) {
    setVoice({ status: 'speaking' });
    const barge = conversing && getDevice().settings.voice.selfTest === 'passed' ? watchForBargeIn(() => stopSpeaking()) : null;
    try {
      await say(result.message);
    } finally {
      void barge?.then((stop) => stop());
    }
  }
  // Cancelled, or a newer turn started while speaking: that one owns what happens next.
  if (turn !== undefined && turns.active?.id !== turn) return;
  setVoice({ status: settled });
  // "mic band karo": the conversation ends here, by voice.
  if (result.stopListening) conversing = false;
  if (conversing && getDevice().settings.voice.conversation) startListening(true);
}

/** `continuing` is the conversation listening again by itself; otherwise the shopkeeper pressed the mic. */
export function startListening(continuing = false) {
  const turn: ListenTurn = { id: ++listenId, lang: getState().data.settings.lang, scope: getState().scope };
  stopTapped = false;
  if (!continuing) {
    haptic(8);
    conversing = getDevice().settings.voice.conversation;
    lastHeard = Date.now();
  }
  stopSpeaking();
  turns.cancel();
  session?.abort();
  session = null;
  openAssistant(false);
  const failed = recentBrowserFailure;
  const retryLocal = failed && failed.lang === turn.lang && failed.scope === turn.scope && Date.now() - failed.at < 30_000;
  routeListen(turn, retryLocal ? failed.code : undefined);
}

function routeListen(turn: ListenTurn, browserFailure?: RecognitionErrorCode) {
  const { stt } = getDevice().settings;
  const lang = turn.lang;
  // Every language listens the same way as Hindi: the browser's recognition, which copes best with a noisy
  // counter. IndicConformer on this computer is used when switched on in Settings, or with no internet.
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if ((stt.indic || offline || browserFailure) && INDIC_STT_LANGS.includes(lang) && typeof navigator !== 'undefined' && navigator.mediaDevices) {
    setVoice({ status: 'listening', interim: '', error: null });
    // IndicConformer in the speech service on this computer, if it answers within 1.5 s.
    void cachedReachable(`indic|${stt.indicUrl}|${lang}`, () => indicSttReachable(stt.indicUrl, lang)).then((ok) => {
      if (!isCurrentListen(turn) || getState().voice.status !== 'listening') return;
      if (ok) session = indicListen(stt.indicUrl, lang, handlers(turn));
      else otherListen(turn, browserFailure);
    });
    return;
  }
  otherListen(turn, browserFailure);
}

/** Whisper on this computer if chosen and answering, else the browser's recognition. */
function otherListen(turn: ListenTurn, browserFailure?: RecognitionErrorCode) {
  const { stt } = getDevice().settings;
  // Offline, the browser's recognition (Chrome sends audio to a server) cannot work: Whisper on
  // this computer is tried even when it is not the chosen engine.
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if ((stt.provider === 'whisper' || offline || browserFailure) && typeof navigator !== 'undefined' && navigator.mediaDevices) {
    setVoice({ status: 'listening', interim: '', error: null });
    // Decide within 1.5 s: whisper on this computer, or the browser's recognition.
    void cachedReachable(`whisper|${stt.url}`, () => whisperReachable(stt.url)).then((ok) => {
      if (!isCurrentListen(turn) || getState().voice.status !== 'listening') return;
      setSttHealth(ok ? 'ok' : 'down');
      const { data } = getState();
      if (ok) session = whisperListen(stt.url, turn.lang, vocabularyPrompt(data), handlers(turn));
      else if (browserFailure) {
        recentBrowserFailure = null;
        setVoice({ status: 'error', interim: '', error: errorText(browserFailure) });
      } else if (offline) setVoice({ status: 'error', interim: '', error: voiceErrors(data.settings.lang).offline });
      else browserListen(turn);
    });
    return;
  }
  if (browserFailure) setVoice({ status: 'error', interim: '', error: errorText(browserFailure) });
  else browserListen(turn);
}

function browserListen(turn: ListenTurn) {
  const callbacks = handlers(turn);
  const onError = (code: RecognitionErrorCode) => {
    if (!isCurrentListen(turn)) return;
    if (stopTapped || !['network', 'service', 'unsupported', 'language'].includes(code)) {
      callbacks.onError(code);
      return;
    }
    // The laptop can be on Wi-Fi while the browser speech service is unreachable.
    // Start a fresh local listen. Late results from the browser belong to the failed turn.
    session = null;
    recentBrowserFailure = { lang: turn.lang, scope: turn.scope, at: Date.now(), code };
    routeListen({ ...turn, id: ++listenId }, code);
  };
  if (!recognitionSupported()) return onError('unsupported');
  setVoice({ status: 'listening', interim: '', error: null });
  const started = listen(getPack(turn.lang).speechLocale, { ...callbacks, onError });
  if (isCurrentListen(turn)) session = started;
}

function handlers(turn: ListenTurn): ListenHandlers {
  return {
    onInterim: (text) => {
      if (isCurrentListen(turn)) setVoice({ interim: text });
    },
    onTranscribing: () => {
      if (isCurrentListen(turn)) setVoice({ status: 'transcribing' });
    },
    onFinal: (heard, confidence, alternatives) => {
      if (!isCurrentListen(turn)) return;
      session = null;
      lastHeard = Date.now();
      markSpeechEnd();
      // The browser's other guesses are used only when its best one is not understood.
      const text = bestHeard(heard, alternatives);
      setVoice({ status: 'processing', interim: text });
      void submitTextAssisted(text, 'voice', text === heard ? confidence : undefined).then(respond);
    },
    onError: (code) => {
      if (!isCurrentListen(turn)) return;
      session = null;
      if (code === 'aborted') return setVoice({ status: 'idle' });
      if (code === 'no-speech' && conversing) {
        // Hands-free: keep listening through quiet moments (serving a customer), up to a minute.
        if (!stopTapped && Date.now() - lastHeard < HANDS_FREE_IDLE_MS) return startListening(true);
        conversing = false;
        return setVoice({ status: 'idle', interim: '' });
      }
      if (code === 'no-speech') {
        const msg = getPack(getState().data.settings.lang).messages.noSpeech;
        setVoice({ status: 'error', interim: '', error: msg });
        if (getState().data.settings.speak) void say(msg);
        return;
      }
      // A service that just failed is checked again next turn, not trusted from the cache.
      if (code === 'service' || code === 'network') resetVoiceHealth();
      setVoice({ status: 'error', interim: '', error: errorText(code) });
    },
  };
}

/** Stop listening and process whatever was heard. If nothing was heard, hands-free listening ends too. */
export function stopListening() {
  stopTapped = true;
  if (session) session.stop();
  else if (getState().voice.status === 'listening') cancelVoice();
}

export function cancelVoice() {
  listenId++;
  conversing = false;
  turns.cancel();
  session?.abort();
  session = null;
  stopSpeaking();
  setVoice({ status: 'idle', interim: '' });
}

/** Typed or demo text goes through exactly the same parser and executor (and local AI, when on). */
export function submitTyped(text: string, source: 'text' | 'demo' = 'text') {
  cancelVoice();
  setVoice({ status: 'processing', interim: '', error: null });
  if (source === 'demo') {
    // The guided demo always uses the parser, so it behaves the same everywhere.
    void respond(submitText(text, source));
    return;
  }
  void submitTextAssisted(text, source).then(respond);
}
