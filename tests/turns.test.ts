import { describe, expect, it } from 'vitest';
import { TurnManager } from '../src/ai/turns';
import { sentences } from '../src/ai/providers';
import { OllamaProvider } from '../src/assistant/llm';

describe('turns', () => {
  it('a new turn aborts the previous one and makes it stale', () => {
    const t = new TurnManager();
    const a = t.begin();
    expect(t.isCurrent(a.id)).toBe(true);
    const b = t.begin();
    expect(a.signal.aborted).toBe(true);
    expect(t.isCurrent(a.id)).toBe(false);
    expect(t.isCurrent(b.id)).toBe(true);
    t.cancel();
    expect(b.signal.aborted).toBe(true);
    expect(t.isCurrent(b.id)).toBe(false);
  });

  it('aborting the turn stops the model request at once', async () => {
    let seen: AbortSignal | undefined;
    const fetcher = ((_u: string, init?: RequestInit) => {
      seen = init?.signal ?? undefined;
      return new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))));
    }) as unknown as typeof fetch;
    const llm = new OllamaProvider('http://x', 'm', fetcher);
    const ctl = new AbortController();
    const p = llm.completeJson([{ role: 'user', content: 'hi' }], 20_000, ctl.signal);
    ctl.abort();
    await expect(p).rejects.toThrow();
    expect(seen?.aborted).toBe(true);
  });

  it('splits replies into sentences for streaming speech', () => {
    expect(sentences('Bill saved. Total ek sau rupaye. Aur kuch?')).toEqual(['Bill saved.', 'Total ek sau rupaye.', 'Aur kuch?']);
    expect(sentences('बिल बन गया। और कुछ?')).toEqual(['बिल बन गया।', 'और कुछ?']);
  });
});
