import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListenHandlers } from '../src/voice/recognition';

vi.mock('../src/voice/vad', () => ({
  VAD_RATE: 16_000,
  COMMAND: {},
  appVad: async () => ({}),
  runVad: async (_vad: unknown, _stream: unknown, _options: unknown, onEvent: (event: unknown) => void) => {
    onEvent({ type: 'end', audio: new Float32Array(1600) });
    return () => null;
  },
}));

import { recordAndTranscribe } from '../src/voice/whisper';

function handlers(): ListenHandlers {
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: vi.fn() }] }) },
  });
  return { onInterim: vi.fn(), onTranscribing: vi.fn(), onFinal: vi.fn(), onError: vi.fn() };
}

afterEach(() => vi.unstubAllGlobals());

describe('local speech recording', () => {
  it('signals transcription separately, then delivers the recognized Telugu', async () => {
    let resolve!: (result: { text: string }) => void;
    const pending = new Promise<{ text: string }>((done) => { resolve = done; });
    const h = handlers();
    recordAndTranscribe(() => pending, h);
    await vi.waitFor(() => expect(h.onTranscribing).toHaveBeenCalledOnce());
    expect(h.onInterim).not.toHaveBeenCalled();
    expect(h.onFinal).not.toHaveBeenCalled();
    resolve({ text: 'రమేష్ బాకీ ఎంత' });
    await vi.waitFor(() => expect(h.onFinal).toHaveBeenCalledWith('రమేష్ బాకీ ఎంత', undefined));
  });

  it('discards a transcript that arrives after cancellation', async () => {
    let resolve!: (result: { text: string }) => void;
    const pending = new Promise<{ text: string }>((done) => { resolve = done; });
    const h = handlers();
    const session = recordAndTranscribe(() => pending, h);
    await vi.waitFor(() => expect(h.onTranscribing).toHaveBeenCalledOnce());
    session.abort();
    resolve({ text: 'రమేష్ బాకీ ఎంత' });
    await pending;
    expect(h.onFinal).not.toHaveBeenCalled();
    expect(h.onError).not.toHaveBeenCalled();
  });
});
