import { beforeEach, describe, expect, it } from 'vitest';
import { NATURAL_VOICES, naturalAvailable, resetNaturalHealth, speakNatural, speechPieces, stopNatural, warmAllNatural, warmNatural } from '../src/voice/naturalVoice';
import { usesNaturalVoice } from '../src/assistant/device';
import type { Lang } from '../src/types';

/** A fake voice service: answers each /synth after `delay` ms, or fails on the listed pieces. */
function service(opts: { delay?: number; failOn?: string[]; status?: number } = {}) {
  const asked: string[] = [];
  const impl = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { text: string; voice: string };
    asked.push(body.text);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, opts.delay ?? 1);
      init?.signal?.addEventListener('abort', () => (clearTimeout(t), reject(new DOMException('aborted', 'AbortError'))));
    });
    if (opts.failOn?.includes(body.text)) return new Response('no', { status: 500 });
    return new Response(body.text, { status: opts.status ?? 200 });
  }) as typeof fetch;
  return { impl, asked };
}

function player() {
  const played: string[] = [];
  const play = async (blob: Blob) => void played.push(await blob.text());
  return { play, played };
}

beforeEach(() => {
  stopNatural();
  resetNaturalHealth();
});

describe('speechPieces', () => {
  it('cuts at sentence ends, and at commas for slow voices', () => {
    const t = 'डाळ दोन किलो, एकशे ऐंशी रुपये. एकूण दोन हजार चारशे पन्नास रुपये.';
    expect(speechPieces(t, false)).toEqual(['डाळ दोन किलो, एकशे ऐंशी रुपये.', 'एकूण दोन हजार चारशे पन्नास रुपये.']);
    expect(speechPieces(t, true)).toEqual(['डाळ दोन किलो,', 'एकशे ऐंशी रुपये.', 'एकूण दोन हजार चारशे पन्नास रुपये.']);
  });
  it('joins very short pieces to the next one', () => {
    expect(speechPieces('Ok, total four hundred fifty rupees.', true)).toEqual(['Ok, total four hundred fifty rupees.']);
  });
  it('handles the danda', () => {
    expect(speechPieces('মোট দুই হাজার টাকা। ধন্যবাদ আপনাকে।', false)).toHaveLength(2);
  });
});

describe('speakNatural', () => {
  it('plays every piece in order', async () => {
    const s = service();
    const p = player();
    const r = await speakNatural('डाळ दोन किलो, एकशे ऐंशी रुपये.', { url: 'http://x', lang: 'mr', fetchImpl: s.impl, play: p.play });
    expect(r).toEqual({ status: 'done' });
    expect(p.played).toEqual(['डाळ दोन किलो,', 'एकशे ऐंशी रुपये.']);
  });

  it('asks for the chosen voice of the language', async () => {
    let voice = '';
    const impl = (async (_u: string, init?: RequestInit) => {
      voice = JSON.parse(String(init?.body)).voice;
      return new Response('a');
    }) as typeof fetch;
    await speakNatural('Total.', { url: 'http://x', lang: 'en', fetchImpl: impl, play: player().play });
    expect(voice).toBe(NATURAL_VOICES.en.voice);
  });

  it('hands the whole reply to the device voice when the service is down', async () => {
    const impl = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    const r = await speakNatural('Total four hundred fifty rupees.', { url: 'http://x', lang: 'en', fetchImpl: impl, play: player().play });
    expect(r).toMatchObject({ status: 'failed', rest: 'Total four hundred fifty rupees.' });
    // and does not wait for the dead service again right away
    expect(naturalAvailable()).toBe(false);
    const again = await speakNatural('Hello there.', { url: 'http://x', lang: 'en', fetchImpl: impl, play: player().play });
    expect(again).toMatchObject({ status: 'failed', rest: 'Hello there.' });
  });

  it('falls back when the first piece is too slow', async () => {
    const s = service({ delay: 200 });
    const r = await speakNatural('Total four hundred fifty rupees.', { url: 'http://x', lang: 'en', fetchImpl: s.impl, play: player().play, firstPieceTimeoutMs: 20 });
    expect(r).toMatchObject({ status: 'failed', rest: 'Total four hundred fifty rupees.' });
  });

  it('says the rest with the device voice when a later piece fails', async () => {
    const s = service({ failOn: ['एकशे ऐंशी रुपये.'] });
    const p = player();
    const r = await speakNatural('डाळ दोन किलो, एकशे ऐंशी रुपये. धन्यवाद, पुन्हा या.', { url: 'http://x', lang: 'mr', fetchImpl: s.impl, play: p.play });
    expect(p.played).toEqual(['डाळ दोन किलो,']);
    expect(r).toMatchObject({ status: 'failed', rest: 'एकशे ऐंशी रुपये. धन्यवाद, पुन्हा या.' });
  });

  it('stops without falling back when interrupted (barge-in)', async () => {
    const s = service({ delay: 5 });
    const played: string[] = [];
    const play = async (blob: Blob) => {
      played.push(await blob.text());
      stopNatural(); // the shopkeeper speaks over the first piece
    };
    const r = await speakNatural('Item added. Total four hundred fifty rupees.', { url: 'http://x', lang: 'en', fetchImpl: s.impl, play });
    expect(r).toEqual({ status: 'stopped' });
    expect(played).toEqual(['Item added.']);
    expect(naturalAvailable()).toBe(true);
  });

  it('a new reply stops the one before it', async () => {
    const s = service({ delay: 30 });
    const first = speakNatural('First reply here.', { url: 'http://x', lang: 'en', fetchImpl: s.impl, play: player().play });
    const second = speakNatural('Second reply here.', { url: 'http://x', lang: 'en', fetchImpl: s.impl, play: player().play });
    expect(await first).toEqual({ status: 'stopped' });
    expect(await second).toEqual({ status: 'done' });
  });

  it('never sends digits: the device voice reads them instead', async () => {
    const s = service();
    const r = await speakNatural('Total 450 rupees.', { url: 'http://x', lang: 'en', fetchImpl: s.impl, play: player().play });
    expect(r).toMatchObject({ status: 'failed' });
    expect(s.asked).toEqual([]);
  });

  it('asks for the next piece while the first is playing', async () => {
    const s = service({ delay: 1 });
    let askedDuringFirst = 0;
    const play = async (blob: Blob) => {
      if ((await blob.text()) === 'डाळ दोन किलो,') {
        await new Promise((r) => setTimeout(r, 20));
        askedDuringFirst = s.asked.length;
      }
    };
    await speakNatural('डाळ दोन किलो, एकशे ऐंशी रुपये.', { url: 'http://x', lang: 'mr', fetchImpl: s.impl, play });
    expect(askedDuringFirst).toBe(2);
  });
});

describe('warmNatural', () => {
  it('shares one request when asked twice at once', async () => {
    let calls = 0;
    const impl = (async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return new Response('{}');
    }) as typeof fetch;
    const [a, b] = await Promise.all([warmNatural('http://x/', 'mr', impl), warmNatural('http://x', 'mr', impl)]);
    expect([a, b, calls]).toEqual([true, true, 1]);
    await warmNatural('http://x', 'mr', impl);
    expect(calls).toBe(2);
  });
});

describe('warmAllNatural', () => {
  it("warms the shop's language first, then the other OmniVoice languages (Hindi and English use the browser's voice)", async () => {
    const order: string[] = [];
    const impl = (async (_url: string, init?: RequestInit) => {
      const { lang } = JSON.parse(String(init?.body)) as { lang: string };
      order.push(lang);
      return new Response('{}', { status: lang === 'ta' ? 503 : 200 });
    }) as typeof fetch;
    const ready = await warmAllNatural('http://x', 'te', impl);
    expect(order).toEqual(['te', 'ta', 'mr', 'bn']);
    expect(ready).toEqual(['te', 'mr', 'bn']);
  });
});

describe('which voice each language uses by default', () => {
  const tts = { natural: true, url: 'http://x' };
  it('Hindi and English: the browser voice; Telugu, Tamil, Marathi, Bengali: OmniVoice', () => {
    expect(['hi', 'en', 'te', 'ta', 'mr', 'bn'].map((l) => usesNaturalVoice(l as Lang, tts))).toEqual([false, false, true, true, true, true]);
    for (const l of ['te', 'ta', 'mr', 'bn'] as const) expect(NATURAL_VOICES[l].voice).toBe('omnivoice:female');
  });
  it('a choice in Settings applies to that language only', () => {
    expect(usesNaturalVoice('hi', { ...tts, byLang: { hi: true } })).toBe(true);
    expect(usesNaturalVoice('te', { ...tts, byLang: { hi: true } })).toBe(true);
    expect(usesNaturalVoice('te', { ...tts, byLang: { te: false } })).toBe(false);
  });
});
