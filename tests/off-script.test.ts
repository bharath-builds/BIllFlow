import { emptyContext } from '../src/state/executor';
import { benchShop } from './fixtures/understanding/shop';
import { describe, expect, it } from 'vitest';
import { fresh, payable, say } from './helpers';
import { movement } from '../src/domain/inventory';

/**
 * Off-script sentences a first-time user (a mentor at the finale) says. Each of these
 * once changed the bill with no question asked; now they answer, ask, or do the right thing.
 */
describe('price questions never touch the bill', () => {
  it.each([
    ['en', 'what is the price of milk', 'Milk is 60 rupees a litre.'],
    ['en', 'price of dal', 'Dal is 90 rupees a kilo.'],
    ['en', 'how much is sugar', 'Sugar is 45 rupees a kilo.'],
    ['en', 'rate of oil', 'Oil is 140 rupees a litre.'],
    ['hi', 'doodh ka rate kya hai', 'Doodh 60 rupaye litre hai.'],
    ['hi', 'cheeni kitne ki hai', 'Cheeni 45 rupaye kilo hai.'],
    ['hi', 'chawal ka bhav kya hai', 'Chawal 60 rupaye kilo hai.'],
    ['te', 'బియ్యం ధర ఎంత', 'బియ్యం కిలోకి 60 రూపాయలు.'],
  ] as const)('%s: "%s"', (lang, text, reply) => {
    const { state, last } = say(fresh(lang), text);
    expect(last.intent).toBe('PRICE_QUERY');
    expect(last.message).toBe(reply);
    expect(last.mutated).toBe(false);
    expect(state.data.draft.items).toHaveLength(0);
  });

  it('a quantity is priced without adding it', () => {
    const { state, last } = say(fresh('hi'), 'do kilo cheeni kitne ki hogi');
    expect(last.message).toContain('90 rupaye');
    expect(state.data.draft.items).toHaveLength(0);
  });

  it('a product already on the bill reads its line', () => {
    const { state, last } = say(fresh('en'), '2 kg rice', 'how much is rice');
    expect(last.message).toBe('Rice on the bill: 2 kilo, 120 rupees, at 60 rupees a kilo.');
    expect(payable(state)).toBe(12000);
  });

  it('a rate with a number still changes the line', () => {
    const { last } = say(fresh('hi'), '2 kilo chawal', 'chawal ka rate 70');
    expect(last.intent).toBe('UPDATE_PRICE');
  });

  it('keeps an open question open', () => {
    const { state } = say(fresh('en'), 'add 2 kurkure', 'price of milk');
    expect(state.ctx.pending?.kind).toBe('need_rate');
  });
});

describe('"that" and "it" are not "one more"', () => {
  it('"how much is that" is the total', () => {
    const { state, last } = say(fresh('en'), '2 kg rice', 'how much is that');
    expect(last.intent).toBe('BILL_TOTAL');
    expect(payable(state)).toBe(12000);
  });
  it('"what is it" changes nothing', () => {
    const { state } = say(fresh('en'), '2 kg rice', 'what is it');
    expect(payable(state)).toBe(12000);
  });
  it.each(['add it again', 'that one again', 'one more', 'same again'])('"%s" still adds one more', (text) => {
    const { state } = say(fresh('en'), '2 kg rice', text);
    expect(state.data.draft.items[0].qtyMilli).toBe(3000);
  });
});

describe('an open question is not answered by an unrelated command', () => {
  it('"change dal to 1 kg" while asked "Did you mean Milk?" changes dal', () => {
    const start = say(fresh('en'), 'sugar 1 kg, dal half kg').state;
    const doodh = start.data.products.find((p) => p.id === 'p_doodh')!;
    const asked = { ...start, ctx: { ...start.ctx, pending: { kind: 'choose_product' as const, options: [doodh.id], parsed: { raw: '2 milky', name: 'milky', match: { productId: doodh.id, score: 0.7, alternatives: [] }, qtyMilli: 2000, unit: null, pricePaise: null, priceKind: null }, queue: [], learnable: false, doubt: true } } };
    const { state, last } = say(asked, 'change dal to 1 kg');
    expect(last.intent).toBe('UPDATE_QUANTITY');
    expect(state.data.draft.items.map((i) => i.name)).not.toContain('Doodh');
    expect(state.data.draft.items.find((i) => i.name === 'Daal')?.qtyMilli).toBe(1000);
  });
  it('"add one more kurkure" while asked Kurkure\'s rate asks again instead of adding rice', () => {
    const { state, last } = say(fresh('en'), 'give me 2 kg rice and a packet of kurkure', 'add one more kurkure');
    expect(last.message).toBe('What is the rate for Kurkure?');
    expect(state.data.draft.items.find((i) => i.name === 'Chawal')?.qtyMilli).toBe(2000);
  });
});

describe('everyday English requests', () => {
  it.each([
    ['I want three soaps', 'Sabun', 3000],
    ['I need 2 kg rice', 'Chawal', 2000],
    ['can I get 1 kg sugar', 'Cheeni', 1000],
  ] as const)('"%s"', (text, name, qty) => {
    const { state } = say(fresh('en'), text);
    expect(state.data.draft.items).toEqual([expect.objectContaining({ name, qtyMilli: qty })]);
  });

  it('"give Ramesh 2 kg rice on credit" bills the rice and asks before the udhaar', () => {
    const { state, last } = say(fresh('en'), 'give Ramesh 2 kg rice on credit');
    expect(state.data.draft.items).toEqual([expect.objectContaining({ name: 'Chawal', qtyMilli: 2000 })]);
    expect(state.ctx.pending?.kind).toBe('confirm_credit');
    expect(last.message).toContain("Ramesh's account");
  });

  it('"show me Ramesh history" is his balance', () => {
    expect(say(fresh('en'), 'show me Ramesh history').last.message).toBe('Ramesh owes 250 rupees.');
  });
});

describe('questions about the shop', () => {
  it.each([
    ['en', 'who owes me the most money', 'Most owed: Ramesh 250, Sunita 120. 370 rupees outstanding in total.'],
    ['hi', 'sabse zyada udhaar kiska hai', 'Sabse zyada baaki: Ramesh 250, Sunita 120. Kul baaki 370 rupaye.'],
    ['te', 'ఎవరు ఎక్కువ బాకీ', 'ఎక్కువ బాకీ: Ramesh 250, Sunita 120. మొత్తం బాకీ 370 రూపాయలు.'],
  ] as const)('%s: "%s"', (lang, text, reply) => {
    const { last } = say(fresh(lang), text);
    expect(last.intent).toBe('INSIGHT');
    expect(last.message).toBe(reply);
    expect(last.mutated).toBe(false);
  });

  it.each(['which product sells the most', 'best sellers'])('"%s" lists the best sellers', (text) => {
    expect(say(fresh('en'), text).last.message).toMatch(/^Best sellers in the last 30 days: Milk \(\d+\)/);
  });

  it('"sabse zyada kya bikta hai"', () => {
    expect(say(fresh('hi'), 'sabse zyada kya bikta hai').last.intent).toBe('INSIGHT');
  });

  it('stock of a product that is not tracked says so, and adds nothing', () => {
    const { state, last } = say(fresh('en'), 'stock of rice');
    expect(last.message).toBe('Stock isn\'t tracked for Rice. Turn on "Track stock" for it in Products.');
    expect(state.data.draft.items).toHaveLength(0);
  });

  it('stock and low stock for tracked products', () => {
    const s = fresh('en');
    s.data = {
      ...s.data,
      products: s.data.products.map((p) => (p.id === 'p_chawal' ? { ...p, trackStock: true, minStockMilli: 5000 } : p)),
      movements: [movement('p_chawal', 'opening', 3000, 0)],
    };
    expect(say(s, 'stock of rice').last.message).toBe('3 kilo of Rice left in stock.');
    expect(say(s, 'low stock items').last.message).toBe('Running low: Rice 3 kilo.');
  });
});

describe('changing a saved rate by voice', () => {
  it('asks first, then changes the catalogue and records the price change', () => {
    const { state, results } = say(fresh('hi'), 'chawal ka rate 70 kar do', 'haan', '1 kilo chawal');
    expect(results[0].message).toBe('Chawal ka rate 60 se 70 rupaye kilo kar doon? Aage ke bills mein naya rate lagega.');
    expect(results[0].mutated).toBe(false);
    expect(results[1].message).toBe('Chawal ka naya rate 70 rupaye kilo.');
    expect(state.data.products.find((p) => p.id === 'p_chawal')?.ratePaise).toBe(7000);
    expect(state.data.priceHistory.at(-1)).toMatchObject({ productId: 'p_chawal', oldPaise: 6000, newPaise: 7000 });
    expect(payable(state)).toBe(7000);
  });

  it('"no" leaves the rate alone', () => {
    const { state } = say(fresh('en'), 'set price of rice to 70', 'no');
    expect(state.data.products.find((p) => p.id === 'p_chawal')?.ratePaise).toBe(6000);
  });

  it('a line on the bill still changes only that line', () => {
    const { state, last } = say(fresh('en'), '2 kg rice', 'rice rate 70');
    expect(last.intent).toBe('UPDATE_PRICE');
    expect(state.ctx.pending).toBeNull();
    expect(payable(state)).toBe(14000);
    expect(state.data.products.find((p) => p.id === 'p_chawal')?.ratePaise).toBe(6000);
  });
});

describe('six languages: what mentors are likely to say', () => {
  const items = (s: ReturnType<typeof say>['state']) => s.data.draft.items.map((i) => `${i.name}:${i.qtyMilli / 1000}`);

  it('"half a kilo of dal" is half a kilo, not a rate of 50 paise', () => {
    const { state } = say(fresh('en'), 'add half a kilo of dal');
    expect(items(state)).toEqual(['Daal:0.5']);
    expect(payable(state)).toBe(4500);
  });
  it('"sugar worth 50 rupees" sells 50 rupees of sugar', () => {
    const { state } = say(fresh('en'), 'sugar worth 50 rupees');
    expect(payable(state)).toBe(5000);
  });
  it.each([
    ['hi', 'mujhe do kilo aata chahiye', 'Atta:2'],
    ['hi', 'hume ek kilo cheeni chahiye', 'Cheeni:1'],
    ['hi', 'मुझे दो किलो आटा चाहिए', 'Atta:2'],
    ['hi', 'ek dozen ande', 'Anda:12'],
    ['te', 'అర కిలో పప్పు కూడా', 'Daal:0.5'],
    ['mr', 'अर्धा किलो डाळ पण', 'Daal:0.5'],
    ['ta', 'அரை கிலோ பருப்பும்', 'Daal:0.5'],
  ] as const)('%s "%s" adds %s', (lang, text, want) => {
    const { state } = say(fresh(lang), text);
    expect(items(state)).toEqual([want]);
  });
  it('"anda" (egg) is never read as "kanda" (onion)', () => {
    const { state } = say(fresh('hi'), 'do anda');
    expect(items(state)).toEqual(['Anda:2']);
  });
  it('"do aur" adds two more of the last line', () => {
    const { state } = say(fresh('hi'), 'ek kilo cheeni', 'do aur');
    expect(items(state)).toEqual(['Cheeni:3']);
  });
  it.each([
    ['ta', 'எண்ணெய் விலை என்ன'],
    ['mr', 'तेलाचा भाव काय'],
    ['mr', 'तेल किती रुपये'],
    ['bn', 'তেলের দাম কত'],
    ['bn', 'তেল কত টাকা'],
    ['hi', 'tel kitne rupaye'],
  ] as const)('%s price question "%s" answers and leaves the bill alone', (lang, text) => {
    const { state, last } = say(fresh(lang), 'ek kilo cheeni', text);
    expect(last.intent).toBe('PRICE_QUERY');
    expect(last.message).toContain('140');
    expect(state.data.draft.items).toHaveLength(1);
  });
  it('a number said with rupees is still a price, not a question', () => {
    const { state } = say(fresh('hi'), 'tel 140 rupaye');
    expect(items(state)).toEqual(['Tel:1']);
  });
  it.each([
    ['mr', 'रमेशच्या खात्यावर टाका'],
    ['ta', 'ரமேஷுக்கு கணக்குல போடுங்க'],
    ['bn', 'রমেশের খাতায় লিখুন'],
  ] as const)('%s "%s" puts the bill on Ramesh, never on a new customer', (lang, text) => {
    const { state, last } = say(fresh(lang), 'ek kilo cheeni', text);
    expect(state.ctx.pending?.kind).toBe('confirm_credit');
    expect(last.message).toContain('Ramesh');
    expect(state.data.customers.some((c) => c.name !== 'Ramesh' && c.name.includes('रमेश'))).toBe(false);
  });
  it.each([
    ['ta', 'சுனிதா நூறு ரூபாய் குடுத்தாங்க'],
    ['mr', 'सुनीताने शंभर रुपये दिले'],
    ['bn', 'সুনীতা একশো টাকা দিয়েছে'],
  ] as const)('%s payment "%s" is a payment from Sunita, never an item', (lang, text) => {
    const { state, last } = say(fresh(lang), text);
    expect(last.intent).toBe('RECORD_PAYMENT');
    expect(state.data.draft.items).toHaveLength(0);
  });
  it.each([
    ['ta', 'ஜிபே'],
    ['ta', 'போன்பே'],
    ['hi', 'गुगल पे'],
    ['bn', 'ফোনপে'],
  ] as const)('%s "%s" at checkout saves the bill as UPI', (lang, text) => {
    const { last } = say(fresh(lang), 'ek kilo cheeni', text);
    expect(last.intent).toBe('SAVE_UPI_BILL');
  });
  it.each([
    ['ta', 'அதை எடுத்துடுங்க'],
    ['bn', 'ওটা বাদ দিন'],
    ['hi', 'use hata do'],
  ] as const)('%s "%s" removes the line just added', (lang, text) => {
    const { state } = say(fresh(lang), 'ek kilo cheeni', 'ek sabun', text);
    expect(items(state)).toEqual(['Cheeni:1']);
  });
  it('"remove" with nothing named asks which item instead of guessing', () => {
    const { state, last } = say(fresh('mr'), 'एक किलो साखर', 'चुकलं, काढा');
    expect(last.message).toContain('कोणती वस्तू');
    expect(state.data.draft.items).toHaveLength(1);
  });
  it.each([
    ['ta', 'பில் கிளியர் பண்ணுங்க'],
    ['mr', 'बिल रिकामं करा'],
    ['bn', 'বিল খালি করুন'],
    ['hi', 'bill saaf karo'],
  ] as const)('%s "%s" clears the bill', (lang, text) => {
    const { state } = say(fresh(lang), 'ek kilo cheeni', text);
    expect(state.data.draft.items).toHaveLength(0);
  });
  it.each([
    ['ta', 'பத்து ரூபாய் குறைங்க'],
    ['bn', 'দশ টাকা কম করুন'],
  ] as const)('%s discount "%s" takes 10 rupees off', (lang, text) => {
    const { state } = say(fresh(lang), 'ek kilo cheeni', text);
    expect(payable(state)).toBe(3500);
  });
  it.each([
    ['hi', 'is hafte ki bikri', 'Pichhle 7 din'],
    ['en', 'sales this week', 'last 7 days'],
    ['te', 'ఈ వారం అమ్మకాలు', 'గత 7 రోజుల్లో'],
  ] as const)('%s "%s" reports the week', (lang, text, want) => {
    const { last } = say(fresh(lang), text);
    expect(last.intent).toBe('REPORT_QUERY');
    expect(last.message).toContain(want);
  });
  it('"aaj ka bill Ramesh ke khate mein" is still a credit bill, not a report', () => {
    const { state } = say(fresh('hi'), 'ek kilo cheeni', 'aaj ka bill Ramesh ke khate mein');
    expect(state.ctx.pending?.kind).toBe('confirm_credit');
  });
  it('"the brown sweetener instead of sugar" never adds sugar', () => {
    const { state } = say(fresh('en'), 'the brown sweetener instead of sugar');
    expect(state.data.draft.items).toHaveLength(0);
  });
  it.each(['ta', 'mr', 'bn'] as const)('%s replies to price, insight and summary questions in its own language', (lang) => {
    const ask = { ta: ['எண்ணெய் விலை என்ன', 'இன்னைக்கு எவ்வளவு விற்பனை'], mr: ['तेलाचा भाव काय', 'आज किती विक्री झाली'], bn: ['তেলের দাম কত', 'আজ কত বিক্রি হল'] }[lang];
    for (const text of ask) {
      const { last } = say(fresh(lang), text);
      expect(last.message).not.toMatch(/\b(rupees|Today|sales|litre)\b/);
    }
  });
});

describe('Hindi at the counter', () => {
  const items = (s: ReturnType<typeof say>['state']) => s.data.draft.items.map((i) => `${i.name}:${i.qtyMilli / 1000}`);

  it('"500 ka note diya" says the change and asks to save as cash; never an item or a customer called "note"', () => {
    const { state, last } = say(fresh('hi'), 'do kilo chawal aur ek kilo daal', 'paanch sau ka note diya');
    expect(last.message).toContain('290 rupaye wapas');
    expect(state.ctx.pending?.kind).toBe('confirm_save');
    expect(items(state)).toEqual(['Chawal:2', 'Daal:1']);
    expect(state.data.customers.some((c) => /note/i.test(c.name))).toBe(false);
    const saved = say(state, 'haan').state;
    expect(saved.data.bills.at(-1)?.method).toBe('cash');
  });
  it('"ek aur kurkure" (not stocked) asks its rate instead of adding to the last line', () => {
    const { state, last } = say(fresh('hi'), 'ek kilo cheeni', 'ek aur kurkure');
    expect(last.message).toBe('Kurkure ka rate kya hai?');
    expect(items(state)).toEqual(['Cheeni:1']);
  });
  it('"ek aur maggi" adds a Maggi, not another kilo of sugar', () => {
    const { state } = say(fresh('hi'), 'ek kilo cheeni', 'ek aur maggi');
    expect(items(state)).toEqual(['Cheeni:1', 'Maggi:1']);
  });
  it('"teen nahi do" sets the last line to two', () => {
    const { state } = say(fresh('hi'), 'sabun teen', 'teen nahi do');
    expect(items(state)).toEqual(['Sabun:2']);
  });
  it('"ek kilo cheeni aur" adds a kilo to the sugar already on the bill', () => {
    const { state } = say(fresh('hi'), 'do kilo cheeni', 'ek kilo cheeni aur');
    expect(items(state)).toEqual(['Cheeni:3']);
  });
  it.each(['bill dikhao', 'kya kya liya'])('"%s" reads every line and the total, changing nothing', (text) => {
    const { state, last } = say(fresh('hi'), 'do kilo cheeni', 'ek sabun', text);
    expect(last.message).toBe('Cheeni 2 kilo, Sabun 1 piece. Total 125 rupaye.');
    expect(state.data.draft.items).toHaveLength(2);
  });
});

describe('corrections go to the line just talked about', () => {
  const items = (s: ReturnType<typeof say>['state']) => s.data.draft.items.map((i) => `${i.name}:${i.qtyMilli / 1000}`);
  it('"chawal 4 kilo kar do" then "nahi 3 kilo" corrects rice, not the Maggi below it', () => {
    const { state, last } = say(fresh('hi'), '3 kilo chawal', 'ek maggi', 'bill dikhao', 'चावल 4 किलो कर दो', 'नहीं 3 किलो');
    expect(last.message).toContain('Chawal 3 kilo');
    expect(items(state)).toEqual(['Chawal:3', 'Maggi:1']);
  });
  it('a kilo correction skips a packet line for the latest line sold by weight', () => {
    const { state } = say(fresh('hi'), '3 kilo chawal', 'ek maggi', 'nahi 2 kilo');
    expect(items(state)).toEqual(['Chawal:2', 'Maggi:1']);
  });
  it('"ek aur" after changing rice adds rice', () => {
    const { state } = say(fresh('hi'), '3 kilo chawal', 'ek maggi', 'chawal 4 kilo kar do', 'ek aur');
    expect(items(state)).toEqual(['Chawal:5', 'Maggi:1']);
  });
});

describe('"who owes the most" is never answered with the total', () => {
  it.each([
    ['te', 'అందరికన్నా బాకీ ఎవరిది ఎక్కువ ఉంది'],
    ['te', 'ఎవరి బాకీ ఎక్కువ'],
    ['hi', 'kiska baaki zyada hai'],
    ['hi', 'किसका उधार सबसे ज्यादा है'],
    ['hi', 'kis kis ka baaki hai'],
    ['en', 'whose dues are highest'],
    ['ta', 'யாருக்கு அதிக பாக்கி'],
    ['mr', 'कोणाची बाकी जास्त आहे'],
    ['bn', 'কার বাকি সবচেয়ে বেশি'],
  ] as const)('%s "%s" lists the top debtors', (lang, text) => {
    const { last } = say(fresh(lang), text);
    expect(last.intent).toBe('INSIGHT');
    expect(last.message).toContain('Ramesh 250');
  });
  it.each([
    ['te', 'మొత్తం బాకీ ఎంత', 'REPORT_QUERY'],
    ['hi', 'kul baaki kitna hai', 'REPORT_QUERY'],
    ['hi', 'Ramesh ka kitna baaki hai', 'CHECK_BALANCE'],
    ['te', 'రమేష్ బాకీ ఎంత', 'CHECK_BALANCE'],
  ] as const)('%s "%s" still answers %s', (lang, text, intent) => {
    expect(say(fresh(lang), text).last.intent).toBe(intent);
  });
  it.each([
    ['hi', 'kaun sa saaman zyada bikta hai'],
    ['mr', 'कोणती वस्तू जास्त विकली जाते'],
    ['bn', 'কোন জিনিস সবচেয়ে বেশি বিক্রি হয়'],
  ] as const)('%s "%s" lists the best sellers', (lang, text) => {
    const { last, state } = say(fresh(lang), text);
    expect(last.intent).toBe('INSIGHT');
    expect(state.data.draft.items).toHaveLength(0);
  });
});

describe('"usne / he / అతను … gave" means the customer just talked about, never a new name', () => {
  it.each([
    ['hi', 'Ramesh ka baaki kitna', 'उसने मेरे को 100 दिया'],
    ['hi', 'Ramesh ka baaki kitna', 'usne 100 diye'],
    ['hi', 'Ramesh ka baaki kitna', 'isne mujhe 100 diya'],
    ['en', 'how much does Ramesh owe', 'he gave me 100'],
    ['te', 'రమేష్ బాకీ ఎంత', 'అతను 100 ఇచ్చాడు'],
    ['te', 'రమేష్ బాకీ ఎంత', 'ఆయన నాకు 100 ఇచ్చారు'],
    ['ta', 'ரமேஷ் பாக்கி எவ்வளவு', 'அவர் 100 கொடுத்தார்'],
    ['mr', 'रमेशची बाकी किती', 'त्याने मला 100 दिले'],
    ['bn', 'রমেশের বাকি কত', 'ও আমাকে 100 দিল'],
  ] as const)('%s: "%s" then "%s" asks to confirm 100 from Ramesh', (lang, first, then) => {
    const { last, state } = say(fresh(lang), first, then);
    expect(last.intent).toBe('RECORD_PAYMENT');
    expect(last.message).toContain('Ramesh');
    expect(last.message).toContain('100');
    expect(state.data.customers.some((c) => /usne|उसने|isne|he|అతను|ఆయన|அவர்|त्याने|ও/i.test(c.name))).toBe(false);
  });
  it('with no one talked about, it asks which customer instead of creating one', () => {
    const { last, state } = say(fresh('hi'), 'उसने मेरे को 500 दिया');
    expect(last.message).not.toMatch(/naya customer/i);
    expect(state.ctx.pending?.kind).not.toBe('create_customer');
  });
  it('more than the balance asks to record only the balance', () => {
    const { last } = say(fresh('hi'), 'रमेश को कितना देना है', 'उसने मेरे को 500 दिया');
    expect(last.message).toContain('250');
  });
  it.each(['रमेश को कितना देना है', 'रमेश से कितना लेना है', 'Ramesh ko kitna dena hai'])('"%s" gives Ramesh\'s balance', (text) => {
    expect(say(fresh('hi'), text).last.intent).toBe('CHECK_BALANCE');
  });
});

describe('round 1 readiness P0 fixes (sentences differ from the evaluation set)', () => {
  it('part cash and "the rest on <customer>" is a split, never a full cash bill', () => {
    const { state, last } = say(fresh('en'), 'dal 2 kg', '100 cash and the rest on Sunita');
    expect(last.intent).toBe('SAVE_SPLIT_BILL');
    expect(state.ctx.pending?.kind).toBe('confirm_split');
    expect(state.data.bills).toHaveLength(fresh('en').data.bills.length);
  });
  it('part cash and the rest on an unknown name saves nothing', () => {
    const { state } = say(fresh('en'), 'dal 2 kg', '100 cash and the rest on Zubair');
    expect(state.data.bills).toHaveLength(fresh('en').data.bills.length);
    expect(state.data.draft.items).toHaveLength(1);
  });
  it('Telugu "oka X rendu Y": one X and two Y', () => {
    const { state } = say(fresh('te'), 'oka bread rendu maggi');
    expect(Object.fromEntries(state.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]))).toEqual({ Bread: 1, Maggi: 2 });
  });
  it('Telugu "ముందు" (first) is never a product', () => {
    const { state } = say(fresh('te'), 'ముందు మూడు పార్లే జి ఇవ్వండి');
    expect(state.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000])).toEqual([['Parle-G', 3]]);
  });
  it('crore and lakh are understood: more than the balance offers only the balance', () => {
    expect(say(fresh('hi'), 'Sunita ne 3 crore diye').last.message).toContain('120');
    expect(say(fresh('te'), 'సునీత రెండు లక్షలు ఇచ్చింది').last.message).toContain('120');
  });
  it('కందిపప్పు is toor dal, శనగపప్పు chana dal', () => {
    const shop = { data: benchShop('te'), ctx: emptyContext() };
    expect(say(shop, 'మూడు కిలోలు కందిపప్పు').state.data.draft.items.map((i) => i.productId)).toEqual(['p_daal']);
    expect(say(shop, 'అర కిలో శనగపప్పు').state.data.draft.items.map((i) => i.productId)).toEqual(['p_chana']);
  });
  it('Hindi "phir do X" is two of X; "pehle" (first) is never a product', () => {
    expect(say(fresh('hi'), 'phir do bread dena').state.data.draft.items[0]?.qtyMilli).toBe(2000);
    const first = { data: benchShop('hi'), ctx: emptyContext() };
    expect(say(first, 'pehle teen bread dena').state.data.draft.items.map((i) => [i.productId, i.qtyMilli])).toEqual([['p_bread', 3000]]);
  });
});
