import { describe, expect, it } from 'vitest';
import { fromRows, toRows } from '../src/cloud/mapping';
import { createEmptyData, createSeedData } from '../src/data/seed';
import { editLearned, forgetLearned, learn, LearningError, learnedOfKind, salesCounts } from '../src/domain/learning';
import { detectHeaderRow, suggestMapping } from '../src/import/fields';
import { applyImport, planImport } from '../src/import/plan';
import { parseCsv } from '../src/import/read';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import { loadData, type KeyValueStore } from '../src/storage/persistence';
import type { AppData, Lang } from '../src/types';
import { matchProduct } from '../src/voice/parser';

async function shop(lang: Lang, csv: string): Promise<AppData> {
  const data = createEmptyData(1_000, { shopName: 'Shop', lang, speak: false, onboarded: true, demoMode: false });
  const rows = parseCsv(csv);
  const h = detectHeaderRow(rows);
  return (await applyImport(data, planImport(data, rows, h, suggestMapping(rows[h]), 'skip'), 'shop.csv', 1_500)).data;
}

const RICE = 'Name,Price,Unit\nSona Masoori Rice,60,kg\nBasmati Rice,120,kg\n';
const idOf = (d: AppData, name: string) => d.products.find((p) => p.name === name)!.id;

/** Say each line in turn (optionally with a recogniser confidence per line). */
function say(state: ExecState, ...lines: (string | [string, number])[]) {
  let s = state;
  let out!: ReturnType<typeof runText>;
  for (const line of lines) {
    const [text, confidence] = typeof line === 'string' ? [line, undefined] : line;
    out = runText(s, text, { now: 2_000, confidence });
    s = { data: out.data, ctx: out.ctx };
  }
  return { state: s, out };
}
const start = (data: AppData): ExecState => ({ data, ctx: emptyContext() });

describe('learning product names from explicit confirmations', () => {
  it('"small rice" learned in shop A is an exact match in A and unknown in shop B', async () => {
    const a = await shop('hi', RICE);
    const b = await shop('hi', RICE);
    const asked = say(start(a), 'small rice 2 kilo');
    expect(asked.out.ctx.pending?.kind).toBe('choose_product');
    const taught = say(asked.state, 'sona masoori, yaad rakho');
    expect(taught.out.result.message).toContain('"small rice" matlab Sona Masoori Rice');
    expect(learnedOfKind(taught.state.data.learned, 'product_name')).toEqual([
      expect.objectContaining({ phrase: 'small rice', targetId: idOf(a, 'Sona Masoori Rice'), source: 'confirmation', status: 'active' }),
    ]);
    // Next time in shop A: billed straight away, no question.
    const next = say({ data: { ...taught.state.data, draft: { ...taught.state.data.draft, items: [] } }, ctx: emptyContext() }, 'small rice 3 kilo');
    expect(next.out.ctx.pending).toBeNull();
    expect(next.out.data.draft.items[0]).toMatchObject({ productId: idOf(a, 'Sona Masoori Rice'), totalPaise: 18_000 });
    expect(next.out.data.draft.items[0].uncertain).toBeFalsy();
    // Shop B never learned it: still asks.
    expect(say(start(b), 'small rice 3 kilo').out.ctx.pending?.kind).toBe('choose_product');
    expect(b.learned).toEqual([]);
  });

  it('a near match confirmed with "haan, hamesha" is learned; plain "haan" is not', async () => {
    const data = await shop('hi', 'Name,Price,Unit\nPyaaz,35,kg\nAloo,30,kg\n');
    const unsure = say(start(data), 'pyas 2 kilo');
    expect(unsure.out.ctx.pending?.kind).toBe('choose_product');
    expect(unsure.state.data.draft.items).toHaveLength(0);
    expect(say(unsure.state, 'haan').state.data.learned).toEqual([]);
    const taught = say(unsure.state, 'haan, hamesha');
    expect(taught.out.result.message).toContain('"pyas" matlab Pyaaz');
    const again = say({ data: { ...taught.state.data, draft: { ...taught.state.data.draft, items: [] } }, ctx: emptyContext() }, 'pyas 1 kilo');
    expect(again.out.data.draft.items[0]).toMatchObject({ productId: idOf(data, 'Pyaaz') });
    expect(again.out.data.draft.items[0].uncertain).toBeFalsy();
  });

  it('never learns from low-confidence speech or a cancelled action', async () => {
    const data = await shop('hi', 'Name,Price,Unit\nPyaaz,35,kg\nAloo,30,kg\n');
    // The item itself was heard unclearly.
    const unclear = say(start(data), ['pyaaz 2 kilo', 0.2], 'haan yaad rakho');
    expect(unclear.state.data.learned).toEqual([]);
    expect(unclear.out.result.message).toContain('yaad nahi rakha');
    // The reply was heard unclearly.
    const unclearReply = say(start(data), 'pyas 2 kilo', ['haan yaad rakho', 0.3]);
    expect(unclearReply.state.data.learned).toEqual([]);
    // Cancelled.
    expect(say(start(data), 'pyas 2 kilo', 'nahi').state.data.learned).toEqual([]);
    const rice = await shop('hi', RICE);
    expect(say(start(rice), ['small rice 2 kilo', 0.4], 'pehla, yaad rakho').state.data.learned).toEqual([]);
  });

  it('a learned name wins over a generated name, and never takes a name the shop typed', async () => {
    const data = await shop('hi', RICE);
    const taught = say(start(data), 'chawal 1 kilo', 'doosra, hamesha').state.data;
    const m = matchProduct(['chawal'], taught.products, { learned: taught.learned });
    expect(m).toMatchObject({ productId: idOf(data, 'Basmati Rice'), alternatives: [] });

    const typed = await shop('hi', 'Name,Price,Unit,Other names\nSona Masoori Rice,60,kg,chawal\nBasmati Rice,120,kg,\n');
    expect(() => learn(typed, { kind: 'product_name', phrase: 'chawal', targetId: idOf(typed, 'Basmati Rice') }, 3_000)).toThrow(LearningError);
    expect(() => learn(typed, { kind: 'product_name', phrase: 'Sona Masoori Rice', targetId: idOf(typed, 'Basmati Rice') }, 3_000)).toThrow(/TAKEN/);
    // Another product's learned name is protected too.
    const one = learn(data, { kind: 'product_name', phrase: 'lambu', targetId: idOf(data, 'Basmati Rice') }, 3_000).data;
    expect(() => learn(one, { kind: 'product_name', phrase: 'lambhu', targetId: idOf(data, 'Sona Masoori Rice') }, 3_000)).toThrow(/TAKEN/);
    // Said by voice, the learned name bills the product it belongs to.
    const refused = say(start(one), 'lambu 1 kilo');
    expect(refused.out.data.draft.items[0].productId).toBe(idOf(data, 'Basmati Rice'));
  });

  it('deleting a learned name stops it matching; editing changes the words', async () => {
    const data = await shop('hi', RICE);
    const r = learn(data, { kind: 'product_name', phrase: 'small rice', targetId: idOf(data, 'Sona Masoori Rice') }, 3_000, 'manual');
    expect(say(start(r.data), 'small rice 1 kilo').out.ctx.pending).toBeNull();
    const forgotten = forgetLearned(r.data, r.item!.id, 4_000);
    expect(forgotten.learned[0]).toMatchObject({ status: 'deleted', updatedAt: 4_000 });
    expect(say(start(forgotten), 'small rice 1 kilo').out.ctx.pending?.kind).toBe('choose_product');
    expect(() => editLearned(forgotten, r.item!.id, { phrase: 'x rice' }, 5_000)).toThrow(/NOT_FOUND/);
    const edited = editLearned(r.data, r.item!.id, { phrase: 'chhota chawal' }, 5_000);
    expect(say(start(edited), 'chhota chawal 1 kilo').out.data.draft.items[0].productId).toBe(idOf(data, 'Sona Masoori Rice'));
    expect(say(start(edited), 'small rice 1 kilo').out.ctx.pending?.kind).toBe('choose_product');
  });
});

describe('customer nicknames', () => {
  it('asks "Do you mean …?" for a close name and learns the nickname only with "yaad rakho"', () => {
    const data = createSeedData(1_000);
    const asked = say(start(data), 'Sunil ka kitna baaki hai');
    expect(asked.out.ctx.pending?.kind).toBe('confirm_customer');
    expect(asked.out.result.message).toBe('Kya aapka matlab Sunita hai?');
    expect(say(asked.state, 'haan').out.result.message).toBe('Sunita ka 120 rupaye baaki hai.');
    expect(say(asked.state, 'haan').state.data.learned).toEqual([]);
    const taught = say(asked.state, 'haan, yaad rakho');
    expect(learnedOfKind(taught.state.data.learned, 'customer_nickname')).toEqual([expect.objectContaining({ phrase: 'sunil', targetId: 'cust_sunita' })]);
    // Now an exact match: no question.
    const again = say({ data: taught.state.data, ctx: emptyContext() }, 'Sunil ka kitna baaki hai');
    expect(again.out.result.message).toBe('Sunita ka 120 rupaye baaki hai.');
  });

  it('"nahi" offers a new customer instead', () => {
    const r = say(start(createSeedData(1_000)), 'Sunil ka kitna baaki hai', 'nahi');
    expect(r.out.ctx.pending).toMatchObject({ kind: 'create_customer', name: 'Sunil' });
  });

  it('for a payment, the nickname is saved only once the payment is confirmed', () => {
    const data = createSeedData(1_000);
    const pending = say(start(data), 'Sunil ne 20 diye', 'haan yaad rakho');
    expect(pending.out.ctx.pending?.kind).toBe('confirm_payment');
    expect(pending.state.data.learned).toEqual([]);
    expect(say(pending.state, 'nahi').state.data.learned).toEqual([]);
    const done = say(pending.state, 'haan');
    expect(done.state.data.payments).toHaveLength(1);
    expect(learnedOfKind(done.state.data.learned, 'customer_nickname')).toHaveLength(1);
  });

  it('a nickname cannot be another customer’s name or a product', () => {
    const data = createSeedData(1_000);
    expect(() => learn(data, { kind: 'customer_nickname', phrase: 'Imran', targetId: 'cust_sunita' }, 2_000)).toThrow(/TAKEN/);
    expect(() => learn(data, { kind: 'customer_nickname', phrase: 'doodh', targetId: 'cust_sunita' }, 2_000)).toThrow(/TAKEN/);
  });
});

describe('preferred units', () => {
  it('"doodh 2 packet 60, hamesha" asks once; then "doodh" alone is in packets at the last packet rate', () => {
    let s = start(createSeedData(1_000));
    let r = say(s, 'doodh 2 packet 60, hamesha');
    expect(r.out.ctx.pending?.kind).toBe('confirm_learn');
    expect(r.state.data.learned).toEqual([]);
    r = say(r.state, 'haan');
    expect(learnedOfKind(r.state.data.learned, 'preferred_unit')).toEqual([expect.objectContaining({ targetId: 'p_doodh', unit: 'packet' })]);
    r = say(r.state, 'cash');
    s = { data: r.state.data, ctx: emptyContext() };
    const next = say(s, 'doodh 3');
    expect(next.out.data.draft.items[0]).toMatchObject({ productId: 'p_doodh', unit: 'packet', qtyMilli: 3000, ratePaise: 3000, totalPaise: 9000 });
  });

  it('without "hamesha" no unit question is asked', () => {
    const r = say(start(createSeedData(1_000)), 'doodh 2 packet 60');
    expect(r.out.ctx.pending).toBeNull();
  });
});

describe('ranking equal matches by what the shop sells', () => {
  it('lists the product this shop sold more often first, and still asks', async () => {
    let data = await shop('hi', RICE);
    for (let i = 0; i < 3; i++) data = say({ data, ctx: emptyContext() }, 'basmati 1 kilo', 'cash').state.data;
    expect(salesCounts(data.bills).get(idOf(data, 'Basmati Rice'))).toBe(3);
    const r = say({ data, ctx: emptyContext() }, 'chawal 1 kilo');
    expect(r.out.ctx.pending?.kind).toBe('choose_product');
    expect(r.out.result.message).toBe('Basmati Rice ₹120 ya Sona Masoori Rice ₹60? Kaun sa?');
  });
});

describe('storage and cloud', () => {
  it('migrates v2 data to v3 with an empty learned list', () => {
    const v2 = { ...createSeedData(1_000), version: 2 } as Record<string, unknown>;
    delete v2.learned;
    const mem = new Map([['k', JSON.stringify(v2)]]);
    const store: KeyValueStore = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
    const r = loadData(store, 2_000, 'k');
    expect(r.status).toBe('loaded');
    expect(r.data.version).toBe(3);
    expect(r.data.learned).toEqual([]);
  });

  it('learned items round-trip through the cloud rows, deleted ones included', async () => {
    const data = await shop('hi', RICE);
    const a = learn(data, { kind: 'product_name', phrase: 'small rice', targetId: idOf(data, 'Sona Masoori Rice') }, 3_000);
    const b = learn(a.data, { kind: 'preferred_unit', phrase: 'basmati', targetId: idOf(data, 'Basmati Rice'), unit: 'packet' }, 3_100);
    const d = forgetLearned(b.data, a.item!.id, 3_200);
    const rows = toRows(d, 'shop-1');
    expect(rows.learned_items).toHaveLength(2);
    expect(rows.learned_items[0]).toMatchObject({ shop_id: 'shop-1', kind: 'product_name', status: 'deleted', unit: null });
    expect(fromRows(rows, d.settings, 9_000).learned).toEqual(d.learned);
  });
});
