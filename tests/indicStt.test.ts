import { describe, expect, it, vi } from 'vitest';
import { indicSttReachable, transcribeIndic } from '../src/voice/indicStt';

const json = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);

describe('IndicConformer on this computer (Telugu)', () => {
  it('is used only when the voice service offers that language', async () => {
    const withStt = vi.fn(() => json({ ok: true, stt: { langs: ['hi', 'te'], loaded: true } }));
    expect(await indicSttReachable('http://127.0.0.1:8765', 'te', 1500, withStt as unknown as typeof fetch)).toBe(true);
    const noStt = vi.fn(() => json({ ok: true, stt: null }));
    expect(await indicSttReachable('http://127.0.0.1:8765', 'te', 1500, noStt as unknown as typeof fetch)).toBe(false);
    const down = vi.fn(() => Promise.reject(new Error('refused')));
    expect(await indicSttReachable('http://127.0.0.1:8765', 'te', 1500, down as unknown as typeof fetch)).toBe(false);
  });

  it('loads the model in the background the first time', async () => {
    const f = vi.fn((url: string) => (url.endsWith('/health') ? json({ stt: { langs: ['te'], loaded: false } }) : json({ ok: true })));
    await indicSttReachable('http://127.0.0.1:9999/', 'te', 1500, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledWith('http://127.0.0.1:9999/stt/warm?lang=te', { method: 'POST' });
  });

  it('sends the WAV and returns the text', async () => {
    const f = vi.fn(() => json({ text: '  రమేష్  బాకీ ఎంత ' }));
    const r = await transcribeIndic('http://127.0.0.1:8765', new Uint8Array(44), 'te', f as unknown as typeof fetch);
    expect(r.text).toBe('రమేష్ బాకీ ఎంత');
    expect((f.mock.calls[0] as unknown[])[0]).toBe('http://127.0.0.1:8765/stt?lang=te');
  });

  it('reports a service error so the app can fall back', async () => {
    const f = vi.fn(() => json({}, false));
    await expect(transcribeIndic('http://127.0.0.1:8765', new Uint8Array(44), 'te', f as unknown as typeof fetch)).rejects.toThrow();
  });
});
