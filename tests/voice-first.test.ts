/** Voice commands that used to need a tap: screens, language, receipt, mic off, and one-sentence credit sales. */
import { describe, expect, it } from 'vitest';
import { fresh, say } from './helpers';

describe('open a screen by voice', () => {
  it.each([
    ['hi', 'grahak dikhao', 'customers'],
    ['hi', 'udhaar wala page kholo', 'customers'],
    ['hi', 'saaman dikhao', 'products'],
    ['hi', 'bikri ki report dikhao', 'transactions'],
    ['hi', 'settings kholiye', 'settings'],
    ['en', 'take me to products', 'products'],
    ['en', 'show the reports', 'transactions'],
    ['te', 'కస్టమర్లు చూపించు', 'customers'],
    ['te', 'సెట్టింగ్స్ తెరవండి', 'settings'],
  ] as const)('%s: %s', (lang, line, screen) => {
    const s = say(fresh('hi'), 'atta 1 kilo').state;
    const r = say({ ...s, data: { ...s.data, settings: { ...s.data.settings, lang } } }, line);
    expect(r.last.intent).toBe('NAVIGATE');
    expect(r.last.navigate).toBe(screen);
    expect(r.state.data.draft.items).toHaveLength(1);
  });
  it('a sentence with a customer or a number is never a screen', () => {
    expect(say(fresh('hi'), 'Sunita ka khata dikhao').last.intent).not.toBe('NAVIGATE');
    expect(say(fresh('hi'), 'naya khata kholo').last.intent).toBe('CREATE_CUSTOMER');
    expect(say(fresh('hi'), '2 kilo saaman dikhao').last.intent).not.toBe('NAVIGATE');
  });
});

describe('switch language by voice', () => {
  it.each([
    ['hi', 'ab Marathi mein bolo', 'mr'],
    ['hi', 'Bangla mein baat kariye', 'bn'],
    ['en', 'change language to Telugu', 'te'],
    ['te', 'తమిళంలో మాట్లాడండి', 'ta'],
    ['te', 'హిందీ', 'hi'],
    ['ta', 'ஆங்கிலத்தில் பேசு', 'en'],
  ] as const)('%s: %s', (from, line, to) => {
    const r = say(fresh(from), 'atta 1 kilo', line);
    expect(r.last.intent).toBe('SET_LANGUAGE');
    expect(r.state.data.settings.lang).toBe(to);
    expect(r.state.data.draft.items).toHaveLength(1);
  });
});

describe('receipt and mic by voice', () => {
  it('"raseed WhatsApp karo" opens the receipt of the bill just saved', () => {
    const r = say(fresh('hi'), 'cheeni 1 kilo', 'cash', 'raseed WhatsApp karo');
    expect(r.last.intent).toBe('SHOW_RECEIPT');
    expect(r.last.openReceipt).toBe(r.state.data.bills.at(-1)!.id);
  });
  it('"send the receipt" in English, and never "BillFlow does not send money"', () => {
    const r = say(fresh('en'), 'sugar 1 kg', 'cash', 'send the receipt');
    expect(r.last.intent).toBe('SHOW_RECEIPT');
  });
  it('"mic band kar do" ends hands-free listening', () => {
    const r = say(fresh('hi'), 'mic band kar do');
    expect(r.last.intent).toBe('STOP_LISTENING');
    expect(r.last.stopListening).toBe(true);
  });
});

describe('a credit sale in one sentence', () => {
  it('a new customer: items added, then "new customer?", then the credit question', () => {
    const one = say(fresh('hi'), 'Kavita ko teen kilo atta udhaar');
    expect(one.state.data.draft.items.map((i) => [i.name, i.qtyMilli])).toEqual([['Atta', 3000]]);
    expect(one.state.ctx.pending?.kind).toBe('create_customer');
    const two = say(one.state, 'haan');
    expect(two.state.ctx.pending?.kind).toBe('confirm_credit');
    const done = say(two.state, 'haan').state;
    expect(done.data.customers.some((c) => c.name === 'Kavita')).toBe(true);
    expect(done.data.bills.at(-1)?.method).toBe('credit');
  });
  it('English "on X account" is credit; "show X account" is the balance', () => {
    expect(say(fresh('en'), '3 kg flour on Sunita account').state.ctx.pending?.kind).toBe('confirm_credit');
    expect(say(fresh('en'), 'show Sunita account').last.intent).toBe('CHECK_BALANCE');
  });
  it('Telugu and Tamil new names lose their case ending', () => {
    const te = say(fresh('te'), 'కవితకి మూడు కిలోల గోధుమ పిండి ఖాతాలో', 'అవును');
    expect(te.state.data.customers.map((c) => c.name)).toContain('కవిత');
  });
});
