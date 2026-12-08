import { describe, expect, it } from 'vitest';
import { fromRows, toRows } from '../src/cloud/mapping';
import { BUSINESS_PROFILES } from '../src/data/businesses';
import { createSeedData } from '../src/data/seed';
import { generateAliases } from '../src/domain/aliases';
import { BUSINESSES, businessOf, lineName } from '../src/domain/business';
import { receiptText } from '../src/domain/receipt';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { Lang, Product } from '../src/types';
import { convertQty } from '../src/utils/money';
import { parseCommand } from '../src/voice/parser';
import { NOW } from './helpers';

/**
 * Voice intelligence for every kind of shop: kirana, clothing, medical and other.
 * Every sentence goes through the real parser and executor on that shop's sample data.
 */

type B = (typeof BUSINESSES)[number];

function shop(b: B, lang: Lang = 'hi'): ExecState {
  const seed = createSeedData(NOW, b);
  return { data: { ...seed, settings: { ...seed.settings, lang, speak: false, onboarded: true } }, ctx: emptyContext() };
}

function say(st: ExecState, ...lines: string[]) {
  let s = st;
  let last = null as ReturnType<typeof runText> | null;
  for (const line of lines) {
    last = runText(s, line, { now: NOW });
    s = { data: last.data, ctx: last.ctx };
  }
  return { st: s, out: last! };
}

/** Bill lines as [name with size/colour, quantity, unit, total in rupees]. */
const lines = (st: ExecState) => st.data.draft.items.map((i) => [lineName(i, undefined, 'en'), i.qtyMilli / 1000, i.unit, i.totalPaise / 100]);

const parse = (b: B, text: string, extra: Product[] = []) => {
  const seed = createSeedData(NOW, b);
  return parseCommand(text, { lang: 'hi', products: [...seed.products, ...extra], customers: seed.customers, variants: b === 'clothing' || b === 'other' });
};

describe('shop kinds', () => {
  it('maps every saved shop type to one of the four kinds', () => {
    expect(businessOf('grocery')).toBe('grocery');
    expect(businessOf('general')).toBe('grocery');
    expect(businessOf('supermarket')).toBe('grocery');
    expect(businessOf('clothing')).toBe('clothing');
    expect(businessOf('medical')).toBe('medical');
    expect(businessOf('stationery')).toBe('other');
    expect(businessOf('other')).toBe('other');
    expect(businessOf(undefined)).toBe('grocery');
  });

  for (const b of BUSINESSES) {
    it(`${b}: a complete sample shop with names in six languages`, () => {
      const p = BUSINESS_PROFILES[b];
      const seed = createSeedData(NOW, b);
      expect(seed.settings.category).toBe(p.category);
      expect(seed.settings.shopName).toBe(p.demoShop.shopName);
      expect(seed.products.length).toBeGreaterThanOrEqual(12);
      for (const prod of seed.products) expect(prod.ratePaise).toBeGreaterThan(0);
      if (b !== 'grocery') for (const prod of p.products) expect(Object.keys(prod.names).sort()).toEqual(['bn', 'en', 'hi', 'mr', 'ta', 'te']);
      // History only uses products the shop has.
      for (const [, items] of p.history) for (const [id] of items) expect(seed.products.some((x) => x.id === id)).toBe(true);
      expect(seed.bills.length).toBe(p.history.length);
      for (const l of ['hi', 'en', 'te', 'ta', 'mr', 'bn'] as const) expect(p.examples[l].length).toBeGreaterThan(0);
    });
  }
});

describe('guided demo for every kind of shop runs on the real engine', () => {
  for (const b of BUSINESSES) {
    it(`${b}: every step is understood, nothing is an error or an absurd line`, () => {
      let st = shop(b);
      for (const step of BUSINESS_PROFILES[b].demoSteps) {
        const o = runText(st, step.text, { now: NOW });
        st = { data: o.data, ctx: o.ctx };
        expect(o.command.intent, step.text).not.toBe('UNKNOWN');
        expect(o.result.tone, `${step.text} → ${o.result.message}`).not.toBe('error');
        expect(o.result.message, step.text).not.toMatch(/bahut zyada|very large/);
      }
      expect(st.ctx.pending).toBeNull();
      expect(st.data.bills.length).toBeGreaterThan(BUSINESS_PROFILES[b].history.length);
    });
  }

  for (const b of BUSINESSES) {
    for (const lang of ['hi', 'en', 'te'] as const) {
      it(`${b} / ${lang}: the landing page's Try-it lines`, () => {
        let st = shop(b, lang);
        for (const line of BUSINESS_PROFILES[b].tryScripts[lang]) {
          const o = runText(st, line, { now: NOW });
          st = { data: o.data, ctx: o.ctx };
          expect(o.command.intent, line).not.toBe('UNKNOWN');
          expect(o.result.tone, `${line} → ${o.result.message}`).not.toBe('error');
          expect(st.ctx.pending?.kind, `${line} → ${o.result.message}`).not.toBe('confirm_uncertain');
        }
      });
    }
  }
});

describe('clothing', () => {
  it('keeps sizes and colours on each line; the same shirt in another size is another line', () => {
    const { st } = say(shop('clothing'), 'Do shirt XL, ek jeans 32 size', 'Ek shirt M size bhi', 'Ek neeli saree 1100');
    expect(lines(st)).toEqual([
      ['Shirt (XL)', 2, 'piece', 900],
      ['Jeans (size 32)', 1, 'piece', 900],
      ['Shirt (M)', 1, 'piece', 450],
      ['Saree (blue)', 1, 'piece', 1100],
    ]);
  });

  it('a size number is never a quantity: "32 size", "size 32", "8 number"', () => {
    expect(parse('clothing', 'jeans 32 size 2 piece').items?.[0]).toMatchObject({ variant: 'size 32', qtyMilli: 2000, unit: 'piece' });
    expect(parse('clothing', 'size 32 jeans').items?.[0]).toMatchObject({ variant: 'size 32', qtyMilli: null });
    const chappal: Product = { id: 'x_chappal', name: 'Chappal', names: {}, aliases: [], unit: 'pair', ratePaise: 30000, updatedAt: 0 };
    expect(parse('clothing', 'chappal 8 number ek jodi', [chappal]).items?.[0]).toMatchObject({ variant: 'size 8', match: { productId: 'x_chappal' } });
  });

  it('cloth by the metre, socks by the pair', () => {
    const { st } = say(shop('clothing'), 'Cotton kapda dhai meter', 'Teen pair socks');
    expect(lines(st)).toEqual([
      ['Cotton cloth', 2.5, 'metre', 300],
      ['Socks', 3, 'pair', 240],
    ]);
  });

  it('a lone number close to the price is the price of one; a small one is still a count', () => {
    expect(lines(say(shop('clothing'), 'saree 1100').st)).toEqual([['Saree', 1, 'piece', 1100]]);
    expect(lines(say(shop('clothing'), 'towel 3').st)).toEqual([['Towel', 3, 'piece', 600]]);
  });

  it('a colour that is part of a product name stays in the name', () => {
    const redLabel: Product = { id: 'x_rl', name: 'Red Label', names: {}, aliases: ['red label'], unit: 'packet', ratePaise: 12000, updatedAt: 0 };
    const item = parse('other', 'red label 1 packet', [redLabel]).items?.[0];
    expect(item?.match.productId).toBe('x_rl');
    expect(item?.variant).toBeUndefined();
  });
});

describe('medical', () => {
  it('a number inside a medicine name is part of the name: "Dolo 650 do patta" is 2 strips', () => {
    const it0 = parse('medical', 'Dolo 650 do patta').items?.[0];
    expect(it0).toMatchObject({ match: { productId: 'm_dolo' }, qtyMilli: 2000, unit: 'strip' });
    expect(lines(say(shop('medical'), 'Pan 40 ek patta').st)).toEqual([['Pan 40', 1, 'strip', 120]]);
    // Said without its number, the medicine is still found.
    expect(parse('medical', 'dolo 2 patta').items?.[0]).toMatchObject({ match: { productId: 'm_dolo' }, qtyMilli: 2000 });
  });

  it('asks which medicine for a complaint, never guesses', () => {
    const asked = say(shop('medical'), 'Bukhar ki goli do patta');
    expect(asked.st.ctx.pending?.kind).toBe('choose_product');
    expect(asked.out.result.message).toMatch(/Dolo 650.*Crocin/);
    expect(lines(say(asked.st, 'Dolo').st)).toEqual([['Dolo 650', 2, 'strip', 60]]);
    expect(lines(say(shop('medical', 'te'), 'దగ్గు మందు').st)).toEqual([['Benadryl Cough Syrup', 1, 'piece', 110]]);
    expect(say(shop('medical', 'en'), 'Something for fever').st.ctx.pending?.kind).toBe('choose_product');
  });

  it('"10 goli" is ten tablets: a strip product asks the per-tablet rate instead of billing 10 strips', () => {
    const { st } = say(shop('medical'), '10 goli Becosules');
    expect(st.data.draft.items).toEqual([]);
    expect(st.ctx.pending?.kind).toBe('need_rate');
  });

  it('a patta is the packet a chemist sells tablets in', () => {
    expect(convertQty(2000, 'strip', 'packet')).toBe(2000);
    expect(convertQty(2000, 'packet', 'strip')).toBe(2000);
    expect(convertQty(2000, 'strip', 'piece')).toBeNull();
  });

  it('new medicines a shop adds get complaint names in six languages', () => {
    const calpol = generateAliases({ name: 'Calpol 500', names: {}, aliases: [] });
    for (const n of ['bukhar', 'बुखार', 'జ్వరం', 'காய்ச்சல்']) expect(calpol).toContain(n);
    expect(generateAliases({ name: 'Ascoril Syrup', names: {}, aliases: [] })).toEqual(expect.arrayContaining(['khansi', 'దగ్గు']));
  });
});

describe('other shops (stationery and more)', () => {
  it('the same pen in two colours is two lines; names with numbers work', () => {
    const { st } = say(shop('other'), 'Paanch neele pen, do kaale pen', 'A4 paper ek packet', 'Pencil das');
    expect(lines(st)).toEqual([
      ['Pen (blue)', 5, 'piece', 50],
      ['Pen (black)', 2, 'piece', 20],
      ['A4 Paper', 1, 'packet', 280],
      ['Pencil', 10, 'piece', 50],
    ]);
  });

  it('a garment or stationery item a shop adds gets everyday names', () => {
    expect(generateAliases({ name: 'Silk Saree', names: {}, aliases: [] })).toEqual(expect.arrayContaining(['साड़ी', 'చీర', 'புடவை']));
    expect(generateAliases({ name: 'Classmate Notebook', names: {}, aliases: [] })).toEqual(expect.arrayContaining(['कॉपी', 'నోట్బుక్']));
  });
});

describe('kirana is unchanged', () => {
  it('no sizes or colours, a lone number is still a quantity', () => {
    const seed = createSeedData(NOW, 'grocery');
    const c = parseCommand('daal 2', { lang: 'hi', products: seed.products, customers: seed.customers });
    expect(c.items?.[0]).toMatchObject({ match: { productId: 'p_daal' }, qtyMilli: 2000 });
    expect(lines(say(shop('grocery'), 'Daal 2 kilo 180, chawal 5 kilo 300').st)).toEqual([
      ['Daal', 2, 'kg', 180],
      ['Chawal', 5, 'kg', 300],
    ]);
  });
});

describe('a line’s size or colour is kept everywhere', () => {
  it('on the receipt and through the cloud backup', () => {
    const { st } = say(shop('clothing'), 'Do shirt XL', 'PhonePe se mila');
    const bill = st.data.bills[st.data.bills.length - 1];
    expect(bill.items[0].variant).toBe('XL');
    expect(receiptText(st.data, bill.id)).toContain('Shirt (XL) 2 pc');
    const back = fromRows(toRows(st.data, 'shop_1'), st.data.settings, NOW);
    const restored = back.bills.find((b) => b.id === bill.id)!;
    expect(restored.items[0]).toMatchObject({ name: 'Shirt', variant: 'XL' });
  });
});
