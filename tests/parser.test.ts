import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import type { Lang } from '../src/types';
import { parseCommand } from '../src/voice/parser';
import { NOW } from './helpers';

const seed = createSeedData(NOW);
const parse = (text: string, lang: Lang = 'hi') => parseCommand(text, { lang, products: seed.products, customers: seed.customers });

describe('multi-item parsing', () => {
  it('splits the brief sentence into four items with line totals', () => {
    const c = parse('Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140.');
    expect(c.intent).toBe('ADD_MULTIPLE_ITEMS');
    expect(c.items!.map((i) => [i.match.productId, i.qtyMilli, i.unit, i.pricePaise])).toEqual([
      ['p_daal', 2000, 'kg', 18000],
      ['p_chawal', 5000, 'kg', 30000],
      ['p_cheeni', 1000, 'kg', 4500],
      ['p_tel', 1000, 'l', 14000],
    ]);
  });
  it('splits items without punctuation (typical recogniser output)', () => {
    const c = parse('daal 2 kilo 180 chawal 5 kilo 300 cheeni 1 kilo 45');
    expect(c.items).toHaveLength(3);
  });
  it('reads an explicit per-unit rate', () => {
    for (const t of ['Daal 2 kilo 90 per kilo', 'daal 2 kilo 90 rupaye kilo', 'daal 2 kg ₹90/kg', 'daal 2 kilo, kilo ka 90']) {
      const [item] = parse(t).items!.filter((i) => i.match.productId);
      expect(item.priceKind, t).toBe('rate');
      expect(item.pricePaise, t).toBe(9000);
    }
  });
  it('parses spoken quantities', () => {
    const [item] = parse('aadha kilo cheeni').items!;
    expect([item.match.productId, item.qtyMilli, item.unit]).toEqual(['p_cheeni', 500, 'kg']);
    const [t] = parse('do sau pachaas gram namak').items!;
    expect([t.qtyMilli, t.unit]).toEqual([250_000, 'g']);
  });
});

describe('intent detection', () => {
  it.each([
    ['Cheeni hata do', 'REMOVE_ITEM'],
    ['Chawal 6 kilo kar do', 'UPDATE_QUANTITY'],
    ['Daal ka rate 100 kar do', 'UPDATE_PRICE'],
    ['Das rupaye kam karo', 'APPLY_DISCOUNT'],
    ['10 percent discount', 'APPLY_DISCOUNT'],
    ['discount hatao', 'REMOVE_DISCOUNT'],
    ['naya bill', 'CLEAR_BILL'],
    ['cash', 'SAVE_CASH_BILL'],
    ['Ramesh ke khate mein daal do', 'SAVE_CREDIT_BILL'],
    ['naya customer Suresh 9876501234', 'CREATE_CUSTOMER'],
    ['Ramesh ka kitna baaki hai?', 'CHECK_BALANCE'],
    ['Ramesh ne 200 diye', 'RECORD_PAYMENT'],
    ['Aaj kitna bika?', 'DAILY_SUMMARY'],
    ['Ramesh ko yaad dilao', 'GENERATE_REMINDER'],
    ['undo', 'UNDO'],
    ['haan', 'CONFIRM'],
    ['theek hai', 'CONFIRM'],
    ['nahi', 'CANCEL'],
    ['mausam kaisa hai', 'UNSUPPORTED'],
    ['xyzzy plugh', 'UNKNOWN'],
  ])('%s → %s', (text, intent) => expect(parse(text).intent).toBe(intent));

  it('extracts discount amounts and percentages', () => {
    expect(parse('Das rupaye kam karo').amountPaise).toBe(1000);
    expect(parse('10 percent discount').percent).toBe(10);
  });
  it('extracts customer and phone for a new customer', () => {
    const c = parse('naya customer Suresh 9876501234');
    expect(c.customer?.name).toBe('Suresh');
    expect(c.phone).toBe('9876501234');
  });
  it('flags unknown customers without inventing ids', () => {
    const c = parse('Suresh ke khate mein daal do');
    expect(c.customer).toMatchObject({ name: 'Suresh', customerId: null });
  });
});

describe('fuzzy product matching', () => {
  it('matches misheard and alternate names', () => {
    expect(parse('chaawal 2 kilo').items![0].match.productId).toBe('p_chawal');
    expect(parse('rice 2 kg').items![0].match.productId).toBe('p_chawal');
    expect(parse('piyaz 1 kilo').items![0].match.productId).toBe('p_pyaaz');
  });
  it('reports a lower score for doubtful matches', () => {
    const it0 = parse('chawl 2 kilo').items![0];
    expect(it0.match.productId).toBe('p_chawal');
    expect(it0.match.score).toBeLessThan(1);
  });
});

describe('six languages', () => {
  const cases: [Lang, string, string, Record<string, unknown>][] = [
    ['hi', 'दाल 2 किलो 180 और चावल 5 किलो 300', 'ADD_MULTIPLE_ITEMS', {}],
    ['hi', 'रमेश का कितना बाकी है', 'CHECK_BALANCE', { customer: 'cust_ramesh' }],
    ['hi', 'रमेश ने 200 दिए', 'RECORD_PAYMENT', { customer: 'cust_ramesh', amount: 20000 }],
    ['hi', 'चीनी हटा दो', 'REMOVE_ITEM', {}],
    ['te', 'పప్పు 2 కిలోలు 180, బియ్యం 5 కిలోలు 300', 'ADD_MULTIPLE_ITEMS', {}],
    ['te', 'రమేష్ ఎంత బాకీ', 'CHECK_BALANCE', { customer: 'cust_ramesh' }],
    ['te', 'రమేష్ 200 రూపాయలు ఇచ్చాడు', 'RECORD_PAYMENT', { customer: 'cust_ramesh', amount: 20000 }],
    ['te', 'చక్కెర తీసేయి', 'REMOVE_ITEM', {}],
    ['te', 'రమేష్ ఖాతాలో రాయి', 'SAVE_CREDIT_BILL', { customer: 'cust_ramesh' }],
    ['te', 'ఈరోజు ఎంత అమ్మాం', 'DAILY_SUMMARY', {}],
    ['te', 'pappu 2 kilo 180', 'ADD_ITEM', {}],
    ['ta', 'பருப்பு 2 கிலோ 180', 'ADD_ITEM', {}],
    ['ta', 'ரமேஷ் எவ்வளவு பாக்கி', 'CHECK_BALANCE', { customer: 'cust_ramesh' }],
    ['ta', 'ரமேஷ் 200 ரூபாய் கொடுத்தார்', 'RECORD_PAYMENT', { customer: 'cust_ramesh', amount: 20000 }],
    ['ta', 'சர்க்கரை நீக்கு', 'REMOVE_ITEM', {}],
    ['mr', 'डाळ 2 किलो 180', 'ADD_ITEM', {}],
    ['mr', 'रमेश चे किती बाकी', 'CHECK_BALANCE', { customer: 'cust_ramesh' }],
    ['mr', 'रमेश ने 200 रुपये दिले', 'RECORD_PAYMENT', { customer: 'cust_ramesh', amount: 20000 }],
    ['mr', 'आज किती विकले', 'DAILY_SUMMARY', {}],
    ['bn', 'ডাল 2 কেজি 180', 'ADD_ITEM', {}],
    ['bn', 'রমেশের কত বাকি', 'CHECK_BALANCE', { customer: 'cust_ramesh' }],
    ['bn', 'রমেশ 200 টাকা দিয়েছে', 'RECORD_PAYMENT', { customer: 'cust_ramesh', amount: 20000 }],
    ['bn', 'চিনি বাদ দাও', 'REMOVE_ITEM', {}],
    ['en', 'rice 5 kg 300 and sugar 1 kg 45', 'ADD_MULTIPLE_ITEMS', {}],
    ['en', 'How much does Ramesh owe', 'CHECK_BALANCE', { customer: 'cust_ramesh' }],
    ['en', 'Ramesh paid 200', 'RECORD_PAYMENT', { customer: 'cust_ramesh', amount: 20000 }],
    ['en', 'remove sugar', 'REMOVE_ITEM', {}],
    ['en', "today's sales", 'DAILY_SUMMARY', {}],
  ];
  it.each(cases)('[%s] %s → %s', (lang, text, intent, extra) => {
    const c = parse(text, lang);
    expect(c.intent).toBe(intent);
    if (extra.customer) expect(c.customer?.customerId).toBe(extra.customer);
    if (extra.amount) expect(c.amountPaise).toBe(extra.amount);
  });
});
