import { getPack } from '../voice/languages';
import { listen, recognitionSupported, type ListenSession, type RecognitionErrorCode } from '../voice/recognition';
import { speak, stopSpeaking } from '../voice/synthesis';
import { toSpeechText } from '../voice/speechText';
import type { CommandResult } from '../types';
import { getState, openAssistant, setVoice, submitText } from './store';

/**
 * Orchestrates one voice turn: listen → parse/execute → speak → idle.
 * The microphone is never open while the app is speaking, so the recogniser
 * cannot hear (and act on) the app's own voice.
 */
let session: ListenSession | null = null;

const ERROR_TEXT: Record<RecognitionErrorCode, string> = {
  'no-speech': '',
  'not-allowed': 'Microphone access is blocked. You can type commands below — everything else works the same.',
  unsupported: 'This browser does not support speech recognition. Type commands below, or use Chrome or Edge for voice.',
  network: 'Voice recognition needs an internet connection in this browser. Typing and manual billing still work offline.',
  language: 'Speech recognition for this language is not available in this browser. Try typing, or switch language in Settings.',
  aborted: '',
  other: 'The microphone stopped unexpectedly. Please tap and try again.',
};

function locale() {
  return getPack(getState().data.settings.lang).speechLocale;
}

/** Speak a reply with the shop's chosen voice and speed, in natural pronunciation. */
export function say(message: string) {
  const { lang, voiceURI, speechRate } = getState().data.settings;
  return speak(toSpeechText(message, lang), locale(), { voiceURI, rate: speechRate });
}

/** Read a message aloud again on request (works even when auto-speak is off). */
export async function replay(message: string) {
  session?.abort();
  setVoice({ status: 'speaking' });
  await say(message);
  setVoice({ status: 'idle' });
}

/** Speak a result (if enabled) while keeping the voice state honest. */
export async function respond(result: CommandResult | null) {
  if (!result) {
    setVoice({ status: 'idle' });
    return;
  }
  const settled = result.tone === 'question' || getState().ctx.pending ? 'clarify' : result.tone === 'error' ? 'error' : 'success';
  if (getState().data.settings.speak) {
    setVoice({ status: 'speaking' });
    await say(result.message);
  }
  setVoice({ status: settled });
}

export function startListening() {
  stopSpeaking();
  session?.abort();
  openAssistant(false);
  if (!recognitionSupported()) {
    setVoice({ status: 'error', interim: '', error: ERROR_TEXT.unsupported });
    return;
  }
  setVoice({ status: 'listening', interim: '', error: null });
  session = listen(locale(), {
    onInterim: (text) => setVoice({ interim: text }),
    onFinal: (text, confidence) => {
      session = null;
      setVoice({ status: 'processing', interim: text });
      const result = submitText(text, 'voice', confidence);
      void respond(result);
    },
    onError: (code) => {
      session = null;
      if (code === 'aborted') return setVoice({ status: 'idle' });
      if (code === 'no-speech') {
        const msg = getPack(getState().data.settings.lang).messages.noSpeech;
        setVoice({ status: 'error', interim: '', error: msg });
        if (getState().data.settings.speak) void say(msg);
        return;
      }
      setVoice({ status: 'error', interim: '', error: ERROR_TEXT[code] });
    },
  });
}

/** Stop listening and process whatever was heard. */
export function stopListening() {
  session?.stop();
}

export function cancelVoice() {
  session?.abort();
  session = null;
  stopSpeaking();
  setVoice({ status: 'idle', interim: '' });
}

/** Typed or demo text goes through exactly the same parser and executor. */
export function submitTyped(text: string, source: 'text' | 'demo' = 'text') {
  cancelVoice();
  setVoice({ status: 'processing', interim: '', error: null });
  const result = submitText(text, source);
  void respond(result);
  return result;
}
