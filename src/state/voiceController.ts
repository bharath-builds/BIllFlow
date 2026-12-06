import { getPack } from '../voice/languages';
import { listen, recognitionSupported, type ListenSession, type RecognitionErrorCode } from '../voice/recognition';
import { speak, stopSpeaking } from '../voice/synthesis';
import { speakNatural } from '../voice/naturalVoice';
import { toSpeechText } from '../voice/speechText';
import { toSpokenText } from '../voice/spoken';
import type { CommandResult } from '../types';
import { getDevice, setSttHealth } from '../assistant/device';
import { vocabularyPrompt, whisperListen, whisperReachable } from '../voice/whisper';
import type { ListenHandlers } from '../voice/recognition';
import { turns } from '../ai/turns';
import { watchForBargeIn } from '../voice/bargeIn';
import { getState, openAssistant, setVoice, submitText, submitTextAssisted } from './store';
import { markSpeechEnd } from './metrics';

/**
 * Orchestrates one voice turn: listen → parse/execute → speak → idle.
 * The recogniser is never open while the app is speaking, so it cannot hear
 * (and act on) the app's own voice. In conversation mode the app listens again
 * after each reply until the shopkeeper pauses; on a device that passed the
 * self-hearing test, a separate voice detector (not the recogniser) also
 * listens while the app speaks, and speech stops the app's voice (barge-in).
 */
let session: ListenSession | null = null;
/** True while a conversation (conversation mode, started from the mic) is running. */
let conversing = false;

const ERROR_TEXT: Record<RecognitionErrorCode, string> = {
  'no-speech': '',
  'not-allowed': 'Microphone access is blocked. You can type commands below — everything else works the same.',
  unsupported: 'This browser does not support speech recognition. Type commands below, or use Chrome or Edge for voice.',
  network: 'Voice recognition needs an internet connection in this browser. Typing and manual billing still work offline.',
  language: 'Speech recognition for this language is not available in this browser. Try typing, or switch language in Settings.',
  aborted: '',
  service: 'whisper on this computer did not answer. Tap the microphone to try again; the browser’s recognition is used if it is still down.',
  other: 'The microphone stopped unexpectedly. Please tap and try again.',
};

function locale() {
  return getPack(getState().data.settings.lang).speechLocale;
}

/** Speak a reply with the shop's chosen voice and speed, in natural pronunciation. */
export async function say(message: string): Promise<boolean> {
  const { lang, voiceURI, speechRate } = getState().data.settings;
  // Amounts and quantities become words first, so no voice can misread a price.
  const text = toSpeechText(toSpokenText(message, lang), lang);
  const { tts } = getDevice().settings;
  if (tts.natural) {
    const r = await speakNatural(text, { url: tts.url, lang, rate: speechRate });
    if (r.status === 'done') return true;
    if (r.status === 'stopped') return false;
    // The natural voice could not finish: the device voice says what is left, so nothing is lost.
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
  if (conversing && getDevice().settings.voice.conversation) startListening(true);
}

/** `continuing` is the conversation listening again by itself; otherwise the shopkeeper pressed the mic. */
export function startListening(continuing = false) {
  if (!continuing) conversing = getDevice().settings.voice.conversation;
  stopSpeaking();
  session?.abort();
  openAssistant(false);
  const { stt } = getDevice().settings;
  if (stt.provider === 'whisper' && typeof navigator !== 'undefined' && navigator.mediaDevices) {
    setVoice({ status: 'listening', interim: '', error: null });
    // Decide within 1.5 s: whisper on this computer, or the browser's recognition.
    void whisperReachable(stt.url).then((ok) => {
      setSttHealth(ok ? 'ok' : 'down');
      if (getState().voice.status !== 'listening') return;
      const { data } = getState();
      if (ok) session = whisperListen(stt.url, data.settings.lang, vocabularyPrompt(data), handlers());
      else browserListen();
    });
    return;
  }
  browserListen();
}

function browserListen() {
  if (!recognitionSupported()) {
    setVoice({ status: 'error', interim: '', error: ERROR_TEXT.unsupported });
    return;
  }
  setVoice({ status: 'listening', interim: '', error: null });
  session = listen(locale(), handlers());
}

function handlers(): ListenHandlers {
  return {
    onInterim: (text) => setVoice({ interim: text }),
    onFinal: (text, confidence) => {
      session = null;
      markSpeechEnd();
      setVoice({ status: 'processing', interim: text });
      void submitTextAssisted(text, 'voice', confidence).then(respond);
    },
    onError: (code) => {
      session = null;
      if (code === 'aborted') return setVoice({ status: 'idle' });
      if (code === 'no-speech' && conversing) {
        // A pause ends the conversation quietly.
        conversing = false;
        return setVoice({ status: 'idle', interim: '' });
      }
      if (code === 'no-speech') {
        const msg = getPack(getState().data.settings.lang).messages.noSpeech;
        setVoice({ status: 'error', interim: '', error: msg });
        if (getState().data.settings.speak) void say(msg);
        return;
      }
      setVoice({ status: 'error', interim: '', error: ERROR_TEXT[code] });
    },
  };
}

/** Stop listening and process whatever was heard. */
export function stopListening() {
  session?.stop();
}

export function cancelVoice() {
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
