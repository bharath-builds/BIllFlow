import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ListenHandlers } from '../src/voice/recognition';
import type { Lang } from '../src/types';

const capture = vi.hoisted(() => ({
  audio: null as null | ((frame: Float32Array, speech: boolean) => void),
  event: null as null | ((event: { type: 'end'; audio: Float32Array }) => void),
}));
vi.mock('../src/voice/vad', async (original) => ({
  ...await original<typeof import('../src/voice/vad')>(),
  appVad: async () => ({}),
  runVad: async (_vad: unknown, _stream: unknown, _options: unknown, event: typeof capture.event, _prob: unknown, audio: typeof capture.audio) => {
    capture.audio = audio;
    capture.event = event;
    return () => null;
  },
}));

import { indicListen } from '../src/voice/indicStt';
import { whisperListen } from '../src/voice/whisper';

const samples: [Lang, string][] = [
  ['hi', 'दाल दो किलो'], ['te', 'పప్పు రెండు కిలోలు'], ['ta', 'பருப்பு இரண்டு கிலோ'],
  ['mr', 'डाळ दोन किलो'], ['bn', 'ডাল দুই কিলো'], ['en', 'two kilos of lentils'],
];

afterEach(() => { vi.unstubAllGlobals(); capture.audio = null; capture.event = null; });

describe('microphone previews use the selected language', () => {
  it.each(samples)('shows live %s text without submitting it until recording ends', async (lang, text) => {
    const stop = vi.fn();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } });
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ text }) } as Response));
    vi.stubGlobal('fetch', fetcher);
    const h: ListenHandlers = { onInterim: vi.fn(), onFinal: vi.fn(), onTranscribing: vi.fn(), onError: vi.fn() };
    const indic = ['te', 'ta', 'mr', 'bn'].includes(lang);
    const session = indic ? indicListen('http://speech', lang, h) : whisperListen('http://whisper', lang, '', h);
    await vi.waitFor(() => expect(capture.audio).not.toBeNull());
    for (let i = 0; i < 20; i++) capture.audio!(new Float32Array(512).fill(0.2), true);
    await vi.waitFor(() => expect(h.onInterim).toHaveBeenCalledWith(text));
    expect(h.onFinal).not.toHaveBeenCalled();
    expect(h.onTranscribing).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    if (indic) expect(url).toBe(`http://speech/stt?lang=${lang}`);
    else expect((options.body as FormData).get('language')).toBe(lang);
    capture.event!({ type: 'end', audio: new Float32Array(16_000) });
    await vi.waitFor(() => expect(h.onFinal).toHaveBeenCalledExactlyOnceWith(text, undefined));
    expect(h.onTranscribing).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
    session.abort();
  });
});
