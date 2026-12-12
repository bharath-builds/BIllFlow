import { describe, expect, it, vi } from 'vitest';
import { assist, LLM_TURN_LIMIT_MS } from '../src/assistant/assist';
import type { LlmProvider } from '../src/assistant/llm';
import { loadData, saveData, type KeyValueStore } from '../src/storage/persistence';
import { fresh, NOW, say } from './helpers';

/**
 * Round 1 readiness, phase 3: reliability, checked on behaviour. Restart mid-bill, a local AI that is down,
 * slow or wrong, and money lines while the AI misbehaves.
 */
const memStore = (): KeyValueStore => {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};

class BrokenLlm implements LlmProvider {
  readonly name = 'broken';
  calls = 0;
  constructor(private readonly mode: 'throw' | 'hang' | 'garbage' | 'harmful') {}
  async health() {
    return true;
  }
  async completeJson(_m: unknown, _timeoutMs?: number, _signal?: AbortSignal): Promise<unknown> {
    this.calls++;
    if (this.mode === 'throw') throw new Error('connection refused');
    if (this.mode === 'garbage') return { nonsense: true, action: 'fly' };
    if (this.mode === 'harmful') return { action: 'payment', customer: 'Ramesh', amount: 99999 };
    return new Promise(() => {}); // never answers, and ignores every abort: the worst case

  }
}

describe('restart keeps everything, including an open bill and udhaar', () => {
  it('bill in progress, credit saved, payment recorded: all back after a reload', () => {
    const store = memStore();
    const s = say(fresh('hi'), 'cheeni 2 kilo', 'Ramesh ke khate mein', 'haan', 'Sunita ne 20 diye', 'haan', 'chawal 1 kilo', 'atta 2 kilo').state;
    saveData(s.data, store);
    const back = loadData(store, NOW + 3_600_000);
    expect(back.status).toBe('loaded');
    expect(back.data.bills).toEqual(s.data.bills);
    expect(back.data.ledger).toEqual(s.data.ledger);
    expect(back.data.payments).toEqual(s.data.payments);
    expect(back.data.draft.items.map((i) => i.name)).toEqual(['Chawal', 'Atta']);
  });
});

describe('local AI down, slow or wrong: the shop keeps working and money stays safe', () => {
  it.each(['throw', 'garbage', 'harmful'] as const)('AI that answers "%s": unclear text changes nothing', async (mode) => {
    const st = say(fresh('hi'), 'cheeni 1 kilo').state;
    const llm = new BrokenLlm(mode);
    const o = await assist(st, 'kuch meetha dena bacchon ke liye', { llm, now: NOW });
    expect(llm.calls).toBeGreaterThan(0);
    expect(o.data.bills).toEqual(st.data.bills);
    expect(o.data.payments).toEqual(st.data.payments);
    expect(o.data.ledger).toEqual(st.data.ledger);
    expect(o.ctx.pending?.kind ?? '').not.toMatch(/confirm_payment|confirm_credit/);
  });

  it('a hanging AI does not hold the counter: the answer comes back within the time limit', async () => {
    const st = say(fresh('hi'), 'cheeni 1 kilo').state;
    const t = Date.now();
    const llm = new BrokenLlm('hang');
    const o = await assist(st, 'kuch meetha dena bacchon ke liye', { llm, now: NOW });
    expect(llm.calls).toBeGreaterThan(0);
    const ms = Date.now() - t;
    console.log(`hanging AI: answered in ${ms} ms`);
    expect(ms).toBeLessThan(LLM_TURN_LIMIT_MS + 1_000);
    expect(o.data.draft.items).toHaveLength(1);
  }, 15_000);

  it('a hanging semantic search counts toward the same time limit', async () => {
    const st = say(fresh('hi'), 'cheeni 1 kilo').state;
    const t = Date.now();
    const semantic = { search: () => new Promise<never>(() => undefined) } as unknown as NonNullable<Parameters<typeof assist>[2]['semantic']>;
    const o = await assist(st, 'kuch meetha dena bacchon ke liye', { llm: new BrokenLlm('hang'), semantic, now: NOW });
    expect(Date.now() - t).toBeLessThan(LLM_TURN_LIMIT_MS + 1_000);
    expect(o.data.draft.items).toHaveLength(1);
  }, 15_000);

  it('money lines never reach the AI, even when it is up', async () => {
    const llm = new BrokenLlm('harmful');
    const st = fresh('hi');
    for (const line of ['Ramesh ne 100 diye', 'cheeni 1 kilo', 'Ramesh ke khate mein', 'kitna hua']) await assist(st, line, { llm, now: NOW });
    expect(llm.calls).toBe(0);
  });
});

it('asks the available spoken product question promptly when the local model hangs', async () => {
  const s = fresh('hi');
  const llm = new BrokenLlm('hang');
  vi.useFakeTimers();
  try {
    const turn = assist(s, 'rice pudding 1 kilo', { llm, now: NOW, source: 'voice' });
    await vi.advanceTimersByTimeAsync(2_500);
    const out = await turn;
    expect(llm.calls).toBe(1);
    expect(out.ctx.pending?.kind).toBe('choose_product');
    expect(out.data.draft.items).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});
