import { describe, expect, it } from 'vitest';
import { assist, buildMessages, toCommand, turnContext, validateProposal } from '../src/assistant/assist';
import { SemanticIndex, type Embedder } from '../src/assistant/embeddings';
import type { ChatMessage, LlmProvider } from '../src/assistant/llm';
import { hybridSearchProducts, productDoc, searchProducts } from '../src/assistant/tools';
import { productKinds } from '../src/domain/aliases';
import { emptyContext, executeCommand, runText } from '../src/state/executor';
import { benchShop } from './fixtures/understanding/shop';

/**
 * A fake embedder: each text becomes a bag of keyword dimensions, so "wash
 * clothes" is close to a product whose text mentions washing clothes. Enough to
 * test the plumbing (fusion, caching, fallbacks) without a model.
 */
const VOCAB = ['wash', 'clothes', 'laundry', 'teeth', 'mosquito', 'light', 'dish'];
class FakeEmbedder implements Embedder {
  readonly name = 'fake';
  calls: string[][] = [];
  fail = false;
  async embed(texts: string[]): Promise<Float32Array[]> {
    this.calls.push(texts);
    if (this.fail) throw new Error('down');
    return texts.map((t) => {
      const v = Float32Array.from(VOCAB, (w) => (t.toLowerCase().includes(w) ? 1 : 0));
      const n = Math.hypot(...v) || 1;
      return v.map((x) => x / n);
    });
  }
}

class FakeLlm implements LlmProvider {
  readonly name = 'fake';
  calls: ChatMessage[][] = [];
  constructor(private readonly answer: (prompt: string) => unknown) {}
  async health() {
    return true;
  }
  async completeJson(messages: ChatMessage[]) {
    this.calls.push(messages);
    return this.answer(messages[1].content);
  }
}

describe('product kinds from the grocery dictionary', () => {
  it('describes brand-named products by what they are for', () => {
    const d = benchShop('en');
    const kinds = (id: string) => productKinds(d.products.find((p) => p.id === id)!).join(' ');
    expect(kinds('p_surf')).toMatch(/washing clothes/);
    expect(kinds('p_mosquito')).toMatch(/mosquito/);
    expect(kinds('p_colgate')).toMatch(/teeth/);
  });

  it('puts the kind in the semantic text, never in the names the parser matches', () => {
    const d = benchShop('en');
    const surf = d.products.find((p) => p.id === 'p_surf')!;
    expect(productDoc(surf, productKinds(surf))).toMatch(/washing clothes/);
    expect(surf.autoAliases ?? []).not.toContain('detergent washing powder for washing clothes, laundry');
  });
});

describe('hybrid retrieval', () => {
  it('finds a product by meaning when no word sounds like its name', async () => {
    const d = benchShop('en');
    const words = ['something', 'for', 'the', 'laundry'];
    expect(searchProducts(d, words).map((c) => c.id)).not.toContain('p_surf');
    const index = new SemanticIndex(new FakeEmbedder());
    const ids = (await hybridSearchProducts(d, 'something for the laundry', words, { semantic: index })).map((c) => c.id);
    expect(ids).toContain('p_surf');
  });

  it('keeps the lexical matches when semantic search fails', async () => {
    const d = benchShop('en');
    const e = new FakeEmbedder();
    e.fail = true;
    const ids = (await hybridSearchProducts(d, 'basmati', ['basmati'], { semantic: new SemanticIndex(e) })).map((c) => c.id);
    expect(ids).toEqual(searchProducts(d, ['basmati'], 8).map((c) => c.id));
  });

  it('embeds the catalogue once and then only the query', async () => {
    const d = benchShop('en');
    const e = new FakeEmbedder();
    const index = new SemanticIndex(e);
    await hybridSearchProducts(d, 'wash clothes', ['wash', 'clothes'], { semantic: index });
    const first = e.calls.length;
    await hybridSearchProducts(d, 'clean teeth', ['clean', 'teeth'], { semantic: index });
    expect(e.calls.length - first).toBe(1);
    expect(e.calls.at(-1)).toEqual(['clean teeth']);
    expect(index.size).toBe(d.products.length);
  });

  it('offers the products already on the bill first, for "same again"', async () => {
    const s = runText({ data: benchShop('en'), ctx: emptyContext() }, '2 kilo aloo', { now: 2_000 });
    const ids = (await hybridSearchProducts(s.data, 'same again', ['same', 'again'])).map((c) => c.id);
    expect(ids[0]).toBe('p_potato');
  });
});

describe('the prompt carries the turn context', () => {
  it('lists the bill, the customer being discussed and each product kind', () => {
    let s = runText({ data: benchShop('en'), ctx: emptyContext() }, '1 surf excel', { now: 2_000 });
    s = runText({ data: s.data, ctx: s.ctx }, 'Imran balance', { now: 2_000 });
    const ctx = turnContext(s.data, s.ctx.lastCustomerId);
    expect(ctx.focusCustomer?.id).toBe('cust_imran');
    const m = buildMessages('put it on his account', [{ id: 'p_surf', name: 'Surf Excel', pricePaise: 12_000, unit: 'packet', stockMilli: null, kind: 'detergent' }], [], [], ctx);
    expect(m[1].content).toMatch(/CURRENT BILL:\n- p_surf \| Surf Excel \| 1 packet/);
    expect(m[1].content).toMatch(/CUSTOMER BEING DISCUSSED: cust_imran \| Imran/);
    expect(m[1].content).toMatch(/Surf Excel \(detergent\)/);
  });

  it('offers the customer being discussed, so "his account" can be grounded', async () => {
    let s = runText({ data: benchShop('en'), ctx: emptyContext() }, '1 surf excel', { now: 2_000 });
    s = runText({ data: s.data, ctx: s.ctx }, 'Imran balance', { now: 2_000 });
    const llm = new FakeLlm(() => ({ action: 'credit_bill', customerId: 'cust_imran' }));
    const o = await assist({ data: s.data, ctx: s.ctx }, 'write this down for the gentleman we just discussed', { llm, now: 5_000 });
    expect(o.via).toBe('llm');
    expect(o.ctx.pending).toEqual(expect.objectContaining({ kind: 'confirm_credit', customerId: 'cust_imran' }));
    expect(o.data.bills).toHaveLength(0);
  });
});

describe('asking the model before a parser question (opt-in)', () => {
  const llm = () => new FakeLlm(() => ({ action: 'add_items', items: [{ productId: 'p_basmati', qty: 2, unit: 'kg', price: null, priceKind: null }] }));

  it('is off by default: the parser asks, the model is not called', async () => {
    const d = benchShop('te');
    const text = 'రెండు కిలో బియ్యం';
    const det = runText({ data: d, ctx: emptyContext() }, text, { now: 5_000 });
    expect(det.ctx.pending?.kind).toBe('choose_product');
    const m = llm();
    const o = await assist({ data: d, ctx: emptyContext() }, text, { llm: m, now: 5_000 });
    expect(m.calls).toHaveLength(0);
    expect(o.ctx.pending?.kind).toBe('choose_product');
  });

  it('when on, a valid answer replaces the question; an invalid one leaves it', async () => {
    const d = benchShop('te');
    const text = 'రెండు కిలో బియ్యం';
    const on = await assist({ data: d, ctx: emptyContext() }, text, { llm: llm(), now: 5_000, consultOnQuestion: true });
    expect(on.via).toBe('llm');
    expect(on.data.draft.items).toEqual([expect.objectContaining({ productId: 'p_basmati', qtyMilli: 2000 })]);
    const bad = new FakeLlm(() => ({ action: 'add_items', items: [{ productId: 'p_not_offered', qty: 2, unit: 'kg', price: null, priceKind: null }] }));
    const off = await assist({ data: d, ctx: emptyContext() }, text, { llm: bad, now: 5_000, consultOnQuestion: true });
    expect(off.ctx.pending?.kind).toBe('choose_product');
    expect(off.rejected).toBe('unknown_product');
  });
});

describe('the model may ask "which one?" for a need several products fit', () => {
  const g = { productIds: new Set(['p_cola', 'p_water', 'p_tea']), customerIds: new Set<string>(), numbers: [2] };

  it('accepts only offered, distinct ids and numbers that were said', () => {
    expect(validateProposal({ action: 'choose', productIds: ['p_cola', 'p_water'], qty: 2, unit: null }, g).ok).toBe(true);
    expect(validateProposal({ action: 'choose', productIds: ['p_cola', 'p_nope'], qty: null, unit: null }, g)).toEqual({ ok: false, reason: 'unknown_product' });
    expect(validateProposal({ action: 'choose', productIds: ['p_cola', 'p_cola'], qty: null, unit: null }, g)).toEqual({ ok: false, reason: 'unknown_product' });
    expect(validateProposal({ action: 'choose', productIds: ['p_cola', 'p_water'], qty: 3, unit: null }, g)).toEqual({ ok: false, reason: 'invented_number' });
    expect(validateProposal({ action: 'choose', productIds: ['p_cola'], qty: null, unit: null }, g).ok).toBe(false);
  });

  it('asks which, adds nothing, and learns the words with "pehla, hamesha"', () => {
    const d = benchShop('hi');
    const products = ['p_cola', 'p_water'].map((id) => ({ id, name: id, pricePaise: 2000, unit: 'piece' as const, stockMilli: null }));
    const cmd = toCommand({ action: 'choose', productIds: ['p_cola', 'p_water'], qty: 2, unit: null }, 'do thandi peene wali cheez', products, [], 'text', undefined, 'hi')!;
    expect(cmd.items![0]).toMatchObject({ name: 'thandi peene cheez', qtyMilli: 2000, match: { productId: 'p_cola', alternatives: ['p_water'] } });
    const asked = executeCommand({ data: d, ctx: emptyContext() }, cmd, 5_000);
    expect(asked.ctx.pending).toEqual(expect.objectContaining({ kind: 'choose_product', options: ['p_cola', 'p_water'] }));
    expect(asked.data.draft.items).toEqual([]);
    const picked = runText({ data: asked.data, ctx: asked.ctx }, 'pehla, hamesha', { now: 5_000 });
    expect(picked.data.draft.items.map((i) => [i.productId, i.qtyMilli])).toEqual([['p_cola', 2000]]);
    expect(picked.data.learned.map((l) => [l.phrase, l.targetId])).toEqual([['thandi peene cheez', 'p_cola']]);
  });
});

describe('the model sees short labels, never the shop ids', () => {
  it('maps p1/c1 in its answer back to the real ids', async () => {
    const d = benchShop('en');
    const llm = new FakeLlm((prompt) => {
      expect(prompt).not.toMatch(/p_surf|cust_/);
      const label = /- id: (p\d+) \| Surf Excel/.exec(prompt)?.[1];
      return { action: 'add_items', items: [{ productId: label, qty: null, unit: null, price: null, priceKind: null }] };
    });
    const index = new SemanticIndex(new FakeEmbedder());
    const o = await assist({ data: d, ctx: emptyContext() }, 'something for the laundry', { llm, now: 5_000, semantic: index });
    expect(o.via).toBe('llm');
    expect(o.data.draft.items.map((i) => i.productId)).toEqual(['p_surf']);
  });
});
