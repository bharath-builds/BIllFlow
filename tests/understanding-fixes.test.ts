import { describe, expect, it } from 'vitest';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import { benchShop } from './fixtures/understanding/shop';

/** Run setup sentences (typed in English), then the sentence under test in the shop's language. */
function run(lang: 'hi' | 'en' | 'te', setup: string[], text: string) {
  const shop = benchShop(lang);
  let st: ExecState = { data: shop, ctx: emptyContext() };
  for (const s of setup) {
    const o = runText({ data: { ...st.data, settings: { ...st.data.settings, lang: 'en' } }, ctx: st.ctx }, s);
    st = { data: { ...o.data, settings: shop.settings }, ctx: o.ctx };
  }
  return runText(st, text);
}
const lines = (o: ReturnType<typeof run>) => o.data.draft.items.map((i) => [i.productId, i.qtyMilli]);

describe('understanding fixes (2026-12-05)', () => {
  it('reads a leading Hindi "do" as two', () => {
    expect(lines(run('hi', [], 'do surf aur ek vim'))).toEqual([['p_surf', 2000], ['p_vim', 1000]]);
  });
  it('gives a leading quantity to the next item, not as a price to this one', () => {
    expect(lines(run('te', [], 'రెండు surf ఒక vim'))).toEqual([['p_surf', 2000], ['p_vim', 1000]]);
  });
  it('keeps the "g" of Parle G in the name', () => {
    const o = run('hi', [], 'ek parle g');
    expect(o.ctx.pending).toBeNull();
    expect(lines(o)).toEqual([['p_parleg', 1000]]);
  });
  it('picks the one product the other words point to', () => {
    expect(lines(run('hi', [], 'ek litre fortune tel'))).toEqual([['p_oil', 1000]]);
    expect(lines(run('hi', [], 'pakode banane wala aata'))).toEqual([['p_besan', 1000]]);
    expect(lines(run('en', [], 'one kilo flour for making pakoras'))).toEqual([['p_besan', 1000]]);
  });
  it('does not doubt a match over words that only say what it is for', () => {
    expect(run('hi', [], 'chulha jalane ke liye maachis').ctx.pending).toBeNull();
    expect(run('te', [], 'దోమలు రాకుండా ఉండేది ఇవ్వండి').ctx.pending).toBeNull();
  });
  it('adds nothing for a vague request', () => {
    expect(run('hi', [], 'kuch meetha sa dena').data.draft.items).toEqual([]);
  });
  it('puts the bill on the customer a pronoun points to, naming them first', () => {
    for (const [lang, text] of [['te', 'ఆమె పేరు మీద రాయండి'], ['hi', 'inke naam pe likh lo'], ['en', 'put this bill on her account']] as const) {
      const o = run(lang, ['2 packet maggi', 'Priya balance'], text);
      expect(o.ctx.pending).toEqual(expect.objectContaining({ kind: 'confirm_credit', customerId: 'cust_priya' }));
      expect(o.data.bills).toHaveLength(0);
    }
  });
  it('bills items to a customer in one sentence', () => {
    const o = run('en', [], 'five kilo atta and one tata salt, bill it to Ganesh');
    expect(lines(o)).toEqual([['p_atta', 5000], ['p_salt', 1000]]);
    expect(o.ctx.pending).toEqual(expect.objectContaining({ kind: 'confirm_credit', customerId: 'cust_ganesh' }));
  });
  it('answers a balance question, then runs the request joined by "aur"', () => {
    const o = run('hi', [], 'Ayesha ka hisaab batao aur ek dettol unke liye jodo');
    expect(o.result.message).toMatch(/Ayesha/);
    expect(lines(o)).toEqual([['p_dettol', 1000]]);
  });
  it('understands "brush" and "take off"', () => {
    expect(lines(run('en', ['1 colgate', '1 toothbrush'], 'take off the brush'))).toEqual([['p_colgate', 1000]]);
  });
});

describe('saving the bill, said the usual ways', () => {
  for (const [lang, text] of [
    ['en', 'save the bill'], ['en', 'finish the bill'], ['hi', 'bill save kro'], ['hi', 'save kar do'],
    ['te', 'bill save cheyyi'], ['te', 'బిల్లు సేవ్ చేయండి'], ['ta', 'bill save pannunga'], ['mr', 'bill save kara'], ['bn', 'bill save koro'],
  ] as const) {
    it(`${lang}: "${text}"`, () => {
      const shop = benchShop(lang as 'hi');
      const added = runText({ data: shop, ctx: emptyContext() }, '1 surf excel');
      const o = runText({ data: added.data, ctx: added.ctx }, text);
      expect(o.result.intent).toBe('SAVE_CASH_BILL');
      expect(o.data.bills).toHaveLength(1);
      expect(o.data.draft.items).toEqual([]);
    });
  }
});
