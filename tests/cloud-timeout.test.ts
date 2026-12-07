import { describe, expect, it } from 'vitest';
import { fetchWithTimeout } from '../src/cloud/client';

/** A fetch that never answers until its signal aborts. */
const hanging: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
  });

describe('cloud requests cannot hang', () => {
  it('a request with no answer fails after the time limit', async () => {
    const f = fetchWithTimeout(50, hanging);
    await expect(f('https://example.invalid/rest')).rejects.toMatchObject({ name: 'TimeoutError' });
  });
  it("the caller's own cancel still works", async () => {
    const f = fetchWithTimeout(10_000, hanging);
    const ctl = new AbortController();
    const p = f('https://example.invalid/rest', { signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('a quick answer passes through untouched', async () => {
    const f = fetchWithTimeout(1000, async () => new Response('ok'));
    expect(await (await f('https://example.invalid/rest')).text()).toBe('ok');
  });
});
