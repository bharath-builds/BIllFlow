import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenHandlers } from '../src/voice/recognition';

const listeners = vi.hoisted(() => ({
  sessions: [] as { locale: string; handlers: ListenHandlers; abort: ReturnType<typeof vi.fn> }[],
}));
vi.mock('../src/voice/recognition', () => ({
  recognitionSupported: () => true,
  listen: (locale: string, handlers: ListenHandlers) => {
    const session = { locale, handlers, abort: vi.fn(), stop: vi.fn() };
    listeners.sessions.push(session);
    return session;
  },
}));
vi.mock('../src/voice/indicStt', () => ({
  INDIC_STT_LANGS: ['te', 'ta', 'mr', 'bn'],
  indicSttReachable: vi.fn(async () => true),
  indicListen: (_url: string, lang: string, handlers: ListenHandlers) => {
    const session = { locale: lang, handlers, abort: vi.fn(), stop: vi.fn() };
    listeners.sessions.push(session);
    return session;
  },
}));
vi.mock('../src/voice/synthesis', () => ({ speak: vi.fn(), stopSpeaking: vi.fn() }));

import { updateDevice } from '../src/assistant/device';
import { getState, setLanguage } from '../src/state/store';
import { cancelVoice, resetVoiceHealth, startListening, stopListening } from '../src/state/voiceController';
import { indicSttReachable } from '../src/voice/indicStt';

beforeEach(() => {
  cancelVoice();
  resetVoiceHealth();
  listeners.sessions = [];
  vi.mocked(indicSttReachable).mockResolvedValue(true);
  updateDevice({ stt: { indic: true, provider: 'browser' }, voice: { conversation: false } });
  vi.stubGlobal('navigator', { mediaDevices: {} });
});
afterEach(() => { cancelVoice(); vi.unstubAllGlobals(); });

describe('speaking language changes', () => {
  it('stops Hindi immediately and ignores its late transcript after switching to Telugu', async () => {
    setLanguage('hi');
    startListening();
    const hindi = listeners.sessions[0];
    expect(hindi.locale).toBe('hi-IN');
    hindi.handlers.onInterim('दाल');
    expect(getState().voice.interim).toBe('दाल');
    setLanguage('te');
    expect(hindi.abort).toHaveBeenCalledOnce();
    expect(getState().voice.status).toBe('idle');
    startListening();
    await vi.waitFor(() => expect(listeners.sessions).toHaveLength(2));
    const telugu = listeners.sessions[1];
    expect(telugu.locale).toBe('te');
    telugu.handlers.onInterim('పప్పు');
    hindi.handlers.onInterim('पुराने शब्द');
    hindi.handlers.onFinal('पुराने शब्द');
    expect(getState().voice.status).toBe('listening');
    expect(getState().voice.interim).toBe('పప్పు');
  });

  it('ignores an old language health check that resolves during a new listen', async () => {
    let resolve!: (ready: boolean) => void;
    const pending = new Promise<boolean>((done) => { resolve = done; });
    vi.mocked(indicSttReachable).mockReturnValueOnce(pending);
    setLanguage('te');
    startListening();
    setLanguage('ta');
    startListening();
    await vi.waitFor(() => expect(listeners.sessions).toHaveLength(1));
    expect(listeners.sessions[0].locale).toBe('ta');
    resolve(true);
    await pending;
    await Promise.resolve();
    expect(listeners.sessions).toHaveLength(1);
  });
});

describe('local fallback with Wi-Fi still connected', () => {
  it('starts a local listen after a browser network error and ignores late browser words', async () => {
    setLanguage('te');
    updateDevice({ stt: { indic: false } });
    startListening();
    const browser = listeners.sessions[0];
    browser.handlers.onError('network');
    await vi.waitFor(() => expect(listeners.sessions).toHaveLength(2));
    expect(listeners.sessions[1].locale).toBe('te');
    browser.handlers.onFinal('old order');
    expect(getState().voice.status).toBe('listening');
    listeners.sessions[1].handlers.onInterim('పప్పు');
    expect(getState().voice.interim).toBe('పప్పు');
    startListening();
    await vi.waitFor(() => expect(listeners.sessions).toHaveLength(3));
    expect(listeners.sessions[2].locale).toBe('te');
  });
  it('honours a stop while discovering the local recogniser', async () => {
    setLanguage('te');
    startListening();
    stopListening();
    await Promise.resolve();
    await Promise.resolve();
    expect(listeners.sessions).toHaveLength(0);
    expect(getState().voice.status).toBe('idle');
  });
});
