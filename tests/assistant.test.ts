import { describe, expect, it } from 'vitest';
import { assist, utteranceNumbers, validateProposal } from '../src/assistant/assist';
import type { ChatMessage, LlmProvider } from '../src/assistant/llm';
import { OllamaProvider } from '../src/assistant/llm';
import { searchProducts } from '../src/assistant/tools';
import { createEmptyData, createSeedData } from '../src/data/seed';
import { books, JOURNEYS } from './fixtures/journeys';
import { learn } from '../src/domain/learning';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { AppData } from '../src/types';
import { encodeWav, readWhisperResponse, vocabularyPrompt, whisperReachable } from '../src/voice/whisper';

/** A stand-in model: answers with whatever the test gives it, and records what it was asked. */
class FakeLlm implements LlmProvider {
  readonly name = 'fake';
  calls: ChatMessage[][] = [];
  constructor(private answer: (prompt: string) => unknown) {}
  async health() {
    return true;
  }
  async completeJson(messages: ChatMessage[]) {
    this.calls.push(messages);
    const a = this.answer(messages[1].content);
    if (a instanceof Error) throw a;
    return a;
  }
}

async function play(base: AppData, lines: string[], llm: LlmProvider | null) {
  let s: ExecState = { data: base, ctx: emptyContext() };
  for (const line of lines) {
    const o = await assist(s, line, { llm, now: 5_000 });
    s = { data: o.data, ctx: o.ctx };
  }
  return s.data;
}

describe('assistant: the language model never changes what the parser understands', () => {
  for (const j of JOURNEYS) {
    it(`identical books with the model off and on: ${j.label}`, async () => {
      // A model that would happily do something else if it were asked.
      const meddling = new FakeLlm((p) => {
        const id = /id: (\S+)/.exec(p)?.[1];
        return id ? { action: 'add_items', items: [{ productId: id, qty: null, unit: null, price: null, priceKind: null }] } : { action: 'none' };
      });
      const off = await play(j.base(), j.lines, null);
      const on = await play(j.base(), j.lines, meddling);
      expect(books(on)).toEqual(books(off));
      expect(off.bills.length).toBeGreaterThan(0);
      expect(meddling.calls).toHaveLength(0);
    });
  }
});

describe('assistant: what the model may and may not do', () => {
  const unclear = 'kuch meetha sa dena';
  const seed = () => ({ data: createSeedData(1_000), ctx: emptyContext() });

  it('is asked only when the parser does not understand, with at most 5 retrieved products', async () => {
    const llm = new FakeLlm(() => ({ action: 'none' }));
    const det = runText(seed(), unclear, { now: 5_000 });
    expect(det.result.intent).toBe('UNKNOWN');
    const o = await assist(seed(), unclear, { llm, now: 5_000 });
    expect(llm.calls).toHaveLength(1);
    expect((llm.calls[0][1].content.match(/id: /g) ?? []).length).toBeLessThanOrEqual(5 + 3);
    expect(o.result.message).toBe(det.result.message);
  });

  it('a product it picks from the list is added highlighted, for the shopkeeper to check', async () => {
    const llm = new FakeLlm(() => ({ action: 'add_items', items: [{ productId: 'p_cheeni', qty: null, unit: null, price: null, priceKind: null }] }));
    const s = { data: createSeedData(1_000), ctx: emptyContext() };
    // Make sure sugar is among the retrieved candidates.
    expect(searchProducts(s.data, ['thoda', 'chena', 'dena']).map((c) => c.id)).toContain('p_cheeni');
    const o = await assist(s, 'thoda chena dena', { llm, now: 5_000 });
    expect(o.via).toBe('llm');
    expect(o.data.draft.items).toEqual([expect.objectContaining({ productId: 'p_cheeni', uncertain: true, qtyMilli: 1000 })]);
    expect(o.ctx.pending?.kind).toBe('confirm_uncertain');
  });

  it('rejects a number the shopkeeper did not say', async () => {
    const llm = new FakeLlm(() => ({ action: 'add_items', items: [{ productId: 'p_cheeni', qty: 2, unit: 'kg', price: 999, priceKind: 'total' }] }));
    const o = await assist(seed(), 'thoda chena dena', { llm, now: 5_000 });
    expect(o.rejected).toBe('invented_number');
    expect(o.data.draft.items).toHaveLength(0);
    const pay = new FakeLlm(() => ({ action: 'record_payment', customerId: 'cust_ramesh', amount: 500 }));
    const p = await assist(seed(), 'Ramesh se hisaab barabar', { llm: pay, now: 5_000 });
    expect(pay.calls).toHaveLength(1);
    expect(p.rejected).toBe('invented_number');
    expect(p.data.payments).toHaveLength(0);
  });

  it('never sees a sentence with a negative amount: "Ramesh ne -100 diye" changes nothing', async () => {
    const llm = new FakeLlm(() => ({ action: 'record_payment', customerId: 'cust_ramesh', amount: 100 }));
    for (const text of ['Ramesh ne -100 diye', 'Ramesh ne minus 100 diye']) {
      const o = await assist(seed(), text, { llm, now: 5_000 });
      expect(o.via).toBe('parser');
      expect(o.ctx.pending).toBeNull();
      expect(o.data.payments).toHaveLength(0);
    }
    expect(llm.calls).toHaveLength(0);
  });

  it('accepts numbers said as words, and still asks before money moves', async () => {
    expect(utteranceNumbers('Ramesh ne do sau rupaye bheje the kal', 'hi')).toContain(200);
    const llm = new FakeLlm(() => ({ action: 'record_payment', customerId: 'cust_ramesh', amount: 200 }));
    const o = await assist(seed(), 'Ramesh ne do sau rupaye bheje the kal', { llm, now: 5_000 });
    if (o.via === 'llm') {
      expect(o.ctx.pending?.kind).toBe('confirm_payment');
      expect(o.data.payments).toHaveLength(0);
    } else expect(o.data.payments).toHaveLength(0);
  });

  it('rejects badly shaped proposals before grounding (zod)', () => {
    const g = { productIds: new Set(['a']), customerIds: new Set(['c']), numbers: [2] };
    expect(validateProposal({ action: 'add_items', items: [{ productId: 'a', qty: '2' }] }, g)).toEqual({ ok: false, reason: 'bad_value' });
    expect(validateProposal({ action: 'add_items', items: [{ productId: 'a', qty: 2, unit: 'tonne' }] }, g)).toEqual({ ok: false, reason: 'bad_value' });
    expect(validateProposal({ action: 'add_items', items: [] }, g)).toEqual({ ok: false, reason: 'bad_value' });
    expect(validateProposal({ action: 'record_payment', customerId: 'c', amount: -2 }, g)).toEqual({ ok: false, reason: 'invented_number' });
    expect(validateProposal({ action: 'add_items', items: [{ productId: 'a', qty: 2, unit: '' }] }, g)).toEqual({
      ok: true,
      proposal: { action: 'add_items', items: [{ productId: 'a', qty: 2, unit: null, price: null, priceKind: null }] },
    });
  });

  it('rejects ids that were not offered, unknown actions and non-JSON', () => {
    const g = { productIds: new Set(['a']), customerIds: new Set(['c']), numbers: [2] };
    expect(validateProposal({ action: 'add_items', items: [{ productId: 'zzz', qty: 2 }] }, g)).toEqual({ ok: false, reason: 'unknown_product' });
    expect(validateProposal({ action: 'save_cash_bill' }, g)).toEqual({ ok: false, reason: 'unknown_action' });
    expect(validateProposal('{"action":', g)).toEqual({ ok: false, reason: 'not_json' });
    expect(validateProposal({ action: 'check_balance', customerId: 'x' }, g)).toEqual({ ok: false, reason: 'unknown_customer' });
    expect(validateProposal({ action: 'add_items', items: [{ productId: 'a', qty: 2, unit: 'kg' }] }, g).ok).toBe(true);
  });

  it('falls back to the parser when the model is unreachable (basic mode)', async () => {
    const llm = new FakeLlm(() => new Error('connection refused'));
    const o = await assist(seed(), unclear, { llm, now: 5_000 });
    expect(o.via).toBe('basic');
    expect(o.result.intent).toBe('UNKNOWN');
  });

  it('never answers an open question: the parser and the shopkeeper do', async () => {
    const llm = new FakeLlm(() => ({ action: 'none' }));
    const asked = runText(seed(), 'Ramesh ne 100 diye', { now: 5_000 });
    await assist({ data: asked.data, ctx: asked.ctx }, unclear, { llm, now: 5_000 });
    expect(llm.calls).toHaveLength(0);
  });

  it('decides the model is down within 1.5 seconds', async () => {
    const hang = ((_u: unknown, init?: RequestInit) => new Promise<Response>((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch;
    const t = Date.now();
    expect(await new OllamaProvider('http://x', 'm', hang).health(300)).toBe(false);
    expect(Date.now() - t).toBeLessThan(1_000);
    const refused = await new OllamaProvider('http://127.0.0.1:9', 'm').health();
    expect(refused).toBe(false);
  });
});

describe('conversational product creation', () => {
  const shop = (lang: 'hi' | 'en' | 'te' = 'en') => ({ data: createEmptyData(1_000, { shopName: 'S', lang, speak: false, onboarded: true, demoMode: false }), ctx: emptyContext() });
  const say = (s: ExecState, ...lines: string[]) => {
    let st = s;
    let o!: ReturnType<typeof runText>;
    for (const l of lines) {
      o = runText(st, l, { now: 5_000 });
      st = { data: o.data, ctx: o.ctx };
    }
    return o;
  };

  it('reads name, cost, selling price, unit and opening stock; adds only after "yes"', () => {
    const preview = say(shop(), 'new product sugar, buy at 38, sell at 45, 50 kilo stock');
    expect(preview.ctx.pending).toMatchObject({ kind: 'create_product', awaiting: 'confirm', draft: { name: 'Sugar', unit: 'kg', sellPaise: 4500, costPaise: 3800, stockMilli: 50_000 } });
    expect(preview.data.products).toHaveLength(0);
    const done = say({ data: preview.data, ctx: preview.ctx }, 'yes');
    expect(done.data.products[0]).toMatchObject({ name: 'Sugar', unit: 'kg', ratePaise: 4500, costPaise: 3800, trackStock: true });
    expect(done.data.movements).toEqual([expect.objectContaining({ kind: 'opening', qtyMilli: 50_000 })]);
    expect(done.data.priceHistory.map((p) => [p.kind, p.newPaise])).toEqual([['selling', 4500], ['purchase', 3800]]);
  });

  it('Hindi: "38 mein kharida, 45 mein bechna"', () => {
    const o = say(shop('hi'), 'naya product gud, 38 mein kharida, 45 mein bechna, 20 kilo stock');
    expect(o.ctx.pending).toMatchObject({ draft: { name: 'Gud', sellPaise: 4500, costPaise: 3800, stockMilli: 20_000, unit: 'kg' } });
  });

  it('asks only for what is missing (selling price, unit) and never guesses a bare number', () => {
    const o = say(shop(), 'new product toothpaste 55');
    expect(o.ctx.pending).toMatchObject({ awaiting: 'price', draft: { sellPaise: null } });
    const p = say({ data: o.data, ctx: o.ctx }, '55', 'piece');
    expect(p.ctx.pending).toMatchObject({ awaiting: 'confirm', draft: { sellPaise: 5500, unit: 'piece' } });
  });

  it('an amount in rupees is the selling price ("28 rupees a packet", "₹28")', () => {
    const o = say(shop(), 'new product Tata Salt 28 rupees a packet stock 50');
    expect(o.ctx.pending).toMatchObject({ awaiting: 'confirm', draft: { name: 'Tata Salt', sellPaise: 2800, unit: 'packet', stockMilli: 50_000 } });
    const h = say(shop('hi'), 'naya product namak 28 rupaye packet');
    expect(h.ctx.pending).toMatchObject({ draft: { sellPaise: 2800, unit: 'packet', stockMilli: null } });
    const b = say(shop('hi'), 'naya product basmati 120 rupaye kilo stock 40');
    expect(b.ctx.pending).toMatchObject({ awaiting: 'confirm', draft: { sellPaise: 12_000, unit: 'kg', stockMilli: 40_000 } });
  });

  it('an item said while the price is asked is not taken as the price', () => {
    const o = say(shop('hi'), 'naya product toothpaste', 'chawal 2 kilo');
    expect(o.ctx.pending?.kind === 'create_product' && o.ctx.pending.draft.sellPaise).not.toBe(200);
  });

  it('cancel adds nothing; an existing name is not added twice', () => {
    expect(say(shop(), 'new product sugar sell at 45 per kilo', 'no').data.products).toHaveLength(0);
    const seed = { data: createSeedData(1_000), ctx: emptyContext() };
    const dup = say(seed, 'naya product cheeni, 45 mein bechna kilo');
    expect(dup.result.message).toContain('pehle se');
    expect(dup.data.products).toHaveLength(seed.data.products.length);
  });

  it('Telugu: "కొత్త ప్రోడక్ట్ బెల్లం 60 అమ్ముతాను కిలో"', () => {
    const o = say(shop('te'), 'కొత్త ప్రోడక్ట్ బెల్లం 60 అమ్ముతాను కిలో');
    expect(o.ctx.pending).toMatchObject({ awaiting: 'confirm', draft: { name: 'బెల్లం', sellPaise: 6000, unit: 'kg' } });
  });
});

describe('whisper.cpp speech provider (helpers)', () => {
  it('gives the shop’s own words as a short vocabulary hint, learned names first', () => {
    let data = createSeedData(1_000);
    data = learn(data, { kind: 'product_name', phrase: 'small rice', targetId: 'p_chawal' }, 2_000).data;
    const prompt = vocabularyPrompt(data);
    expect(prompt.startsWith('small rice')).toBe(true);
    expect(prompt).toContain('Ramesh');
    expect(prompt.length).toBeLessThanOrEqual(600);
  });

  it('reads text and a 0–1 confidence from whisper’s JSON', () => {
    expect(readWhisperResponse({ text: ' chawal  do kilo ', segments: [{ avg_logprob: -0.1 }, { avg_logprob: -0.3 }] })).toEqual({ text: 'chawal do kilo', confidence: Math.exp(-0.2) });
    expect(readWhisperResponse({ text: 'x' })).toEqual({ text: 'x' });
  });

  it('writes a valid 16-bit mono WAV header', () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1]), 16_000);
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF');
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(16_000);
    expect(wav.length).toBe(44 + 8);
  });

  it('falls back within 1.5 seconds when whisper-server is not running', async () => {
    const t = Date.now();
    expect(await whisperReachable('http://127.0.0.1:9')).toBe(false);
    const hang = ((_u: unknown, init?: RequestInit) => new Promise<Response>((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch;
    expect(await whisperReachable('http://x', 1_500, hang)).toBe(false);
    expect(Date.now() - t).toBeLessThan(2_000);
  });
});

describe('multi-step plans', () => {
  const seed = () => ({ data: createSeedData(1_000), ctx: emptyContext() });
  const g = { productIds: new Set(['a']), customerIds: new Set(['c']), numbers: [2, 100] };
  it('rejects plans with two money steps, money not last, or too many steps', async () => {
    const { validatePlan } = await import('../src/assistant/assist');
    const pay = { action: 'record_payment', customerId: 'c', amount: 100 };
    const bal = { action: 'check_balance', customerId: 'c' };
    expect(validatePlan({ action: 'plan', steps: [pay, { action: 'credit_bill', customerId: 'c' }] }, g)).toEqual({ ok: false, reason: 'bad_plan' });
    expect(validatePlan({ action: 'plan', steps: [pay, bal] }, g)).toEqual({ ok: false, reason: 'bad_plan' });
    expect(validatePlan({ action: 'plan', steps: [bal, bal, bal, bal] }, g)).toEqual({ ok: false, reason: 'bad_plan' });
    expect(validatePlan({ action: 'plan', steps: [bal, { action: 'check_balance', customerId: 'zz' }] }, g)).toEqual({ ok: false, reason: 'unknown_customer' });
    expect(validatePlan({ action: 'plan', steps: [bal, pay] }, g)).toMatchObject({ ok: true });
  });

  it('runs steps in order and stops at the first question; money still waits for a yes', async () => {
    const llm = new FakeLlm(() => ({
      action: 'plan',
      steps: [
        { action: 'check_balance', customerId: 'cust_ramesh' },
        { action: 'credit_bill', customerId: 'cust_ramesh' },
      ],
    }));
    const start = runText(seed(), 'daal 2 kilo 180', { now: 4_000 });
    const text = 'ramesh wala record kholo phir yeh bhi unka';
    expect(runText({ data: start.data, ctx: start.ctx }, text, { now: 5_000 }).result.intent).toBe('UNKNOWN');
    const o = await assist({ data: start.data, ctx: start.ctx }, text, { llm, now: 5_000 });
    expect(o.via).toBe('llm');
    expect(o.ctx.pending?.kind).toBe('confirm_credit');
    expect(o.data.bills).toHaveLength(start.data.bills.length);
    expect(o.result.tone).toBe('question');
  });

});
