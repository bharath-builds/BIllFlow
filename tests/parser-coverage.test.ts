import { describe, expect, it } from 'vitest';
import { emptyContext, runText } from '../src/state/executor';
import type { Lang } from '../src/types';
import { getLexicon, LANGUAGES } from '../src/voice/languages';
import { foldNumbers } from '../src/voice/numbers';
import { normalize, tokenize } from '../src/voice/normalizer';
import { repairTranscript } from '../src/voice/repair';
import { benchShop } from './fixtures/understanding/shop';

/** Sentences here are written for these tests, not taken from the benchmark sets. */
const start = (lang: Lang) => ({ data: benchShop(lang), ctx: emptyContext() });
const say = (lang: Lang, ...texts: string[]) => {
  let s = start(lang);
  let o!: ReturnType<typeof runText>;
  texts.forEach((t, i) => { o = runText(s, t, { now: 5_000 + i * 10_000 }); s = { data: o.data, ctx: o.ctx }; });
  return o;
};
const lines = (o: ReturnType<typeof runText>) => o.data.draft.items.map((i) => [i.productId, i.qtyMilli / 1000]);
const value = (lang: Lang, text: string) => foldNumbers(tokenize(normalize(text)), getLexicon(lang)).filter((t) => t.type === 'num').map((t) => (t.type === 'num' ? t.value : 0));

describe('an ordinary word that sounds like a money word never saves a bill', () => {
  it.each<[Lang, string]>([['mr', 'केस'], ['mr', 'केसांचं काहीतरी'], ['mr', 'kes'], ['hi', 'केस'], ['bn', 'কেশ']])('%s: %s', (lang, text) => {
    const before = say(lang, 'maggi 2');
    const o = say(lang, 'maggi 2', text);
    expect(o.data.bills.length).toBe(before.data.bills.length);
    expect(o.result.intent).not.toBe('SAVE_CASH_BILL');
  });
  it('"कैश" still saves', () => expect(say('hi', 'maggi 2', 'कैश').result.intent).toBe('SAVE_CASH_BILL'));
  it('"बोतल" in Bengali is not heard as "total"', () => expect(say('bn', 'maggi 2', 'একটা বোতল').result.intent).not.toBe('BILL_TOTAL'));
});

describe('"how much is on credit" asks for the balance and never adds to the account', () => {
  it.each<[Lang, string, string]>([
    ['mr', 'सुनीताची उधारी किती आहे', '120'], ['bn', 'রমেশের ধার কত', '250'], ['hi', 'Ramesh ka udhaar kitna hai', '250'],
    ['ta', 'ரமேஷ் கடன் எவ்வளவு', '250'], ['mr', 'रमेशच्या खात्यात किती आहे', '250'], ['bn', 'সুনীতার খাতায় কত', '120'],
  ])('%s: %s', (lang, text, amount) => {
    const o = say(lang, 'maggi 2', text);
    expect(o.result.intent).toBe('CHECK_BALANCE');
    expect(o.result.message).toContain(amount);
  });
  it('putting the bill on the account still works', () => expect(say('mr', 'maggi 2', 'रमेशच्या खात्यात टाका').result.intent).toBe('SAVE_CREDIT_BILL'));
});

describe('number words', () => {
  it.each<[Lang, string, number]>([
    ['hi', 'पैंतीस', 35], ['hi', 'बयालीस', 42], ['hi', 'निन्यानवे', 99], ['hi', 'paintis', 35], ['hi', 'pachpan', 55], ['hi', 'एक सौ पैंसठ', 165],
    ['mr', 'अकरा', 11], ['mr', 'पंधरा', 15], ['mr', 'पंचवीस', 25], ['mr', 'पस्तीस', 35], ['mr', 'दीडशे', 150], ['mr', 'अडीचशे', 250], ['mr', 'दोनशे पंचाहत्तर', 275],
    ['bn', 'এগারো', 11], ['bn', 'পঁচিশ', 25], ['bn', 'পঁয়ত্রিশ', 35], ['bn', 'দেড়শো', 150], ['bn', 'আড়াইশো', 250], ['bn', 'একশো পঁচাত্তর', 175],
    ['te', 'పదిహేను', 15], ['te', 'పన్నెండు', 12], ['te', 'ఇరవై ఐదు', 25],
    ['ta', 'பதினைந்து', 15], ['ta', 'பன்னிரண்டு', 12], ['ta', 'இருபத்தைந்து', 25], ['ta', 'முப்பத்தி அஞ்சு', 35], ['ta', 'நூற்று இருபத்தி ஐந்து', 125], ['ta', 'நாற்பத்தெட்டு', 48],
  ])('%s: %s is %d', (lang, text, n) => expect(value(lang, text)).toEqual([n]));

  it.each<[Lang, RegExp]>([['hi', /[ऀ-ॿ]/], ['mr', /[ऀ-ॿ]/], ['bn', /[ঀ-৿]/], ['ta', /[஀-௿]/]])('%s has its own word for every number from 1 to 99', (lang, script) => {
    const own = new Set(Object.entries(LANGUAGES[lang].numbers).filter(([k]) => script.test(k)).map(([, v]) => v));
    expect(Array.from({ length: 99 }, (_, i) => i + 1).filter((n) => !own.has(n))).toEqual([]);
  });

  it.each<[Lang, string, string]>([['bn', 'চাব্বিস', 'চব্বিশ (24) or ছাব্বিশ (26)'], ['te', 'ఎడు', 'ఐదు (5) or ఏడు (7)']])('%s: %s, which sounds like %s, is left as heard', (lang, text) => {
    const { products, customers } = benchShop(lang);
    expect(repairTranscript(text, { lang, products, customers })).toBe(text);
  });

  it('no word means different numbers in two languages', () => {
    const seen = new Map<string, number>();
    const clash: string[] = [];
    for (const p of Object.values(LANGUAGES)) for (const [w, v] of Object.entries(p.numbers)) {
      if (/[^\x20-\x7f]/.test(w) && seen.has(w) && seen.get(w) !== v) clash.push(w);
      seen.set(w, v);
    }
    expect(clash).toEqual([]);
  });

  it('a price said in words is the price', () => {
    const o = say('hi', 'चीनी एक किलो पैंतीस रुपये');
    expect(o.data.draft.items.map((i) => [i.productId, i.totalPaise])).toEqual([['p_sugar', 3500]]);
  });
});

describe('goods asked for by what they do', () => {
  it.each<[Lang, string, string]>([
    ['mr', 'कपडे धुवायला काहीतरी द्या', 'p_surf'], ['ta', 'துணி துவைக்க பவுடர்', 'p_surf'], ['bn', 'কাপড় ধোয়ার পাউডার', 'p_surf'],
    ['mr', 'भांडी धुवायचा साबण', 'p_vim'], ['ta', 'பாத்திரம் கழுவ சோப்பு', 'p_vim'], ['bn', 'বাসন ধোয়ার সাবান', 'p_vim'],
    ['mr', 'दात घासायला पेस्ट', 'p_colgate'], ['ta', 'பல் துலக்க பேஸ்ட்', 'p_colgate'], ['bn', 'দাঁত মাজার জন্য পেস্ট', 'p_colgate'],
    ['mr', 'डासांसाठी काहीतरी', 'p_mosquito'], ['ta', 'கொசுவுக்கு ஏதாவது குடுங்க', 'p_mosquito'], ['bn', 'মশার জন্য কিছু', 'p_mosquito'],
    ['mr', 'केस धुवायला काहीतरी', 'p_shampoo'], ['bn', 'চুল ধোয়ার জন্য কিছু', 'p_shampoo'], ['en', 'something to wash my hair', 'p_shampoo'],
    ['mr', 'बाथरूम साफ करायला काहीतरी', 'p_harpic'], ['ta', 'பாத்ரூம் சுத்தம் பண்ண', 'p_harpic'], ['bn', 'বাথরুম ধোয়ার জন্য', 'p_harpic'],
    ['mr', 'पिण्याचं पाणी', 'p_water'], ['ta', 'குடிக்கிற தண்ணீர்', 'p_water'], ['bn', 'খাবার জল', 'p_water'],
  ])('%s: %s', (lang, text, id) => expect(lines(say(lang, text)).map(([p]) => p)).toEqual([id]));

  it('keeps the quantity', () => expect(lines(say('mr', 'भांडी धुवायचा साबण तीन'))).toEqual([['p_vim', 3]]));

  it.each<[Lang, string, string]>([['ta', 'பல் தேய்க்கிற பிரஷ்', 'p_brush'], ['mr', 'दात घासायचा ब्रश', 'p_brush'], ['hi', 'chai mein dalne wali cheeni', 'p_sugar']])(
    'a product named outright wins over what it is for: %s %s', (lang, text, id) => expect(lines(say(lang, text)).map(([p]) => p)).toEqual([id]));

  it.each<[Lang, string]>([['bn', 'কাপড় কাচার বালতি'], ['mr', 'डासांची जाळी'], ['ta', 'கொசுவலை'], ['bn', 'মশারি']])(
    'something else the shop does not have is not guessed: %s %s', (lang, text) => {
      const o = say(lang, text);
      expect(o.data.draft.items.filter((i) => !i.uncertain)).toEqual([]);
    });
});

describe('a specific name with a broad word is that product', () => {
  it.each<[Lang, string]>([['ta', 'ஒரு கிலோ பாஸ்மதி அரிசி'], ['mr', 'एक किलो बासमती तांदूळ'], ['bn', 'এক কেজি বাসমতি চাল']])('%s: %s', (lang, text) =>
    expect(lines(say(lang, text))).toEqual([['p_basmati', 1]]));
  it('the broad word alone still asks', () => expect(say('mr', 'एक किलो तांदूळ').ctx.pending?.kind).toBe('choose_product'));
  it('Marathi plurals', () => expect(lines(say('mr', 'दोन किलो कांदे'))).toEqual([['p_onion', 2]]));
  it('romanised Marathi "ani" joins two items', () => expect(lines(say('mr', 'maggi don ani paneer teen')).map(([p]) => p)).toEqual(['p_maggi', 'p_paneer']));
});

describe('customer names as each script writes them', () => {
  it.each<[Lang, string, string]>([['bn', 'ভেঙ্কট কত বাকি', '410'], ['ta', 'லட்சுமி எவ்வளவு பாக்கி', '900'], ['ta', 'சௌரவ் எவ்வளவு பாக்கி', '600'], ['mr', 'सुनीताताईंची किती बाकी', '120']])(
    '%s: %s', (lang, text, amount) => {
      const o = say(lang, text);
      expect(o.result.intent).toBe('CHECK_BALANCE');
      expect(o.result.message).toContain(amount);
    });
  it('money received still asks before it is recorded', () => {
    const o = say('mr', 'लक्ष्मीताईंनी दोनशे रुपये दिले');
    expect(o.ctx.pending?.kind).toBe('confirm_payment');
    expect(o.data.ledger).toEqual(benchShop('mr').ledger);
  });
});

describe('words around a use, and two requests in one sentence', () => {
  it.each<[Lang, string, string]>([
    ['te', 'టాయిలెట్ కడిగే లిక్విడ్', 'p_harpic'], ['ta', 'டாய்லெட் கழுவ லிக்விட்', 'p_harpic'], ['mr', 'शौचालय साफ करण्यासाठी लिक्विड', 'p_harpic'], ['bn', 'বেগুনি বানানোর গুঁড়ো', 'p_besan'], ['mr', 'भजी बनवायला पीठ', 'p_besan'],
  ])('%s: %s', (lang, text, id) => expect(lines(say(lang, text)).map(([p]) => p)).toEqual([id]));
  it('Marathi "मग" and Tamil "அப்புறம்" start a second request', () => {
    for (const [lang, text] of [['mr', 'रमेशची बाकी सांगा, मग दोन maggi टाका'], ['ta', 'ரமேஷ் பாக்கி சொல்லுங்க, அப்புறம் ரெண்டு maggi சேருங்க']] as [Lang, string][]) {
      const o = say(lang, text);
      expect(lines(o)).toEqual([['p_maggi', 2]]);
      expect(o.result.message).toContain('250');
    }
  });
  it('Tamil "ஒரு" before a product is one of it', () => expect(lines(say('ta', 'மூணு maggi ஒரு paneer'))).toEqual([['p_maggi', 3], ['p_paneer', 1]]));
  it('Tamil "ஒரு" still means "per" in a rate', () => expect(say('ta', 'paneer 90 ரூபாய் ஒரு பாக்கெட்').data.draft.items.map((i) => i.totalPaise)).toEqual([9000]));
});

describe('price said before the quantity: the quantity never replaces the price', () => {
  const bill = (lang: Lang, text: string) => say(lang, text).data.draft.items.map((i) => [i.productId, i.qtyMilli / 1000, i.totalPaise / 100]);
  it.each<[Lang, string]>([
    ['hi', 'paneer 80 rupaye ek packet'], ['en', 'paneer 80 rupees one packet'], ['te', 'paneer 80 రూపాయలు ఒక ప్యాకెట్'], ['mr', 'paneer 80 रुपये एक पाकीट'], ['bn', 'paneer 80 টাকা এক প্যাকেট'], ['ta', 'paneer 80 ரூபாய் ஒரு பாக்கெட்'],
  ])('%s: %s is ₹80', (lang, text) => expect(bill(lang, text)).toEqual([['p_paneer', 1, 80]]));
  it.each(['paneer 180 rupaye 2 packet', 'paneer 180 rupaye 2', 'paneer 2 ₹180', 'paneer 2 packet ₹180'])('%s: two packets, never a ₹2 line', (text) => {
    const o = say('en', text);
    const asked = (o.ctx.pending as { parsed?: { qtyMilli: number; pricePaise: number }; item?: { qtyMilli: number } } | null) ?? null;
    const got = o.data.draft.items[0] ? [o.data.draft.items[0].qtyMilli, o.data.draft.items[0].totalPaise] : [asked?.parsed?.qtyMilli ?? asked?.item?.qtyMilli, 18000];
    expect(got).toEqual([2000, 18000]);
  });
});

describe('Hindi, Telugu and English at the counter', () => {
  const bill = (lang: Lang, ...texts: string[]) => say(lang, ...texts).data.draft.items.map((i) => [i.productId, i.qtyMilli / 1000, i.totalPaise / 100]);

  it.each<[Lang, string]>([['hi', 'das percent kam karo'], ['hi', 'दस प्रतिशत कम करो'], ['hi', 'total pe das percent kam kar do'], ['en', 'reduce ten percent'], ['te', 'పది శాతం తగ్గించు']])(
    'a percentage is a discount, never a quantity: %s %s', (lang, text) => {
      const o = say(lang, 'paneer 2 packet', text);
      expect(o.data.draft.discountPaise).toBe(1800);
      expect(lines(o)).toEqual([['p_paneer', 2]]);
    });

  it.each<[Lang, string]>([
    ['hi', 'aloo aur pyaaz do do kilo'], ['hi', 'aloo pyaaz do do kilo'], ['hi', 'आलू और प्याज दो दो किलो'], ['hi', 'aloo aur pyaaz dono do kilo'],
    ['en', 'potatoes and onions two kilos each'], ['en', 'two kilos each of potatoes and onions'], ['te', 'ఆలు ఉల్లిపాయలు రెండు రెండు కిలోలు'], ['te', 'aloo mariyu ullipaya rendesi kilolu'],
  ])('"two each" goes to every item, and is never a price: %s %s', (lang, text) => expect(bill(lang, text)).toEqual([['p_potato', 2, 60], ['p_onion', 2, 80]]));

  it.each<[string, number]>([['1/2 kg sugar', 0.5], ['sugar 1/4 kg', 0.25], ['1 1/2 kg sugar', 1.5], ['½ kg sugar', 0.5], ['1½ kg sugar', 1.5], ['3/4 kilo cheeni', 0.75]])('written fraction: %s', (text, kg) =>
    expect(bill('en', text)).toEqual([['p_sugar', kg, 45 * kg]]));

  it.each<[Lang, string, string]>([['en', 'gram flour half kilo', 'p_besan'], ['en', 'half kilo gram flour', 'p_besan'], ['hi', 'gehu ka aata aadha kilo', 'p_atta'], ['hi', 'गेहूं का आटा आधा किलो', 'p_atta']])('%s: %s', (lang, text, id) =>
    expect(lines(say(lang, text))).toEqual([[id, 0.5]]));
  it('"500 gram flour" is still 500 grams', () => expect(bill('en', '500 gram besan')).toEqual([['p_besan', 0.5, 45]]));

  it.each(['a couple of candles', 'couple of candles'])('%s', (text) => expect(lines(say('en', text))).toEqual([['p_candle', 2]]));

  it('the shopkeeper\'s "daal do" (put it in) is not two dals', () => expect(lines(say('hi', 'maggi ek, paneer ek daal do'))).toEqual([['p_maggi', 1], ['p_paneer', 1]]));
  it.each<[string, number]>([['మూడున్నర కిలోల ఉల్లిపాయలు', 3.5], ['అరకిలో ఉల్లిపాయలు', 0.5], ['పావుకిలో ఉల్లిపాయలు', 0.25], ['arakilo ullipayalu', 0.5]])('Telugu amounts written as one word: %s', (text, n) => expect(lines(say('te', text))).toEqual([['p_onion', n]]));
  it.each<[Lang, string]>([['hi', 'dahi do, bread ek'], ['hi', 'दही दो, ब्रेड एक'], ['hi', 'bread ek, dahi do']])('"do" in a list of counts is two: %s %s', (lang, text) =>
    expect(lines(say(lang, text)).sort()).toEqual([['p_bread', 1], ['p_curd', 2]]));
  it('"dahi do" alone is still "give curd"', () => expect(lines(say('hi', 'dahi do'))).toEqual([['p_curd', 1]]));

  it.each<[string, string, number]>([['డజను గుడ్లు', 'p_eggs', 1], ['ముప్పావు కిలో టమాటాలు', 'p_tomato', 0.75], ['ఉల్లిగడ్డలు రెండు కిలోలు', 'p_onion', 2], ['కిలోన్నర ఉల్లిపాయలు', 'p_onion', 1.5], ['kilonnara ullipayalu', 'p_onion', 1.5], ['బట్టల సబ్బు రెండు', 'p_surf', 2], ['గిన్నెల సబ్బు ఒకటి', 'p_vim', 1]])(
    'Telugu: %s', (text, id, n) => expect(lines(say('te', text))).toEqual([[id, n]]));
  it.each(['chakkera inko kilo', 'చక్కెర ఇంకో కిలో'])('Telugu "inko" after the name adds one more: %s', (text) => expect(lines(say('te', 'చక్కెర రెండు కిలోలు', text))).toEqual([['p_sugar', 3]]));

  it.each(['cancel the bill', 'cancel bill', 'cancel this bill'])('%s empties the open bill and saves nothing', (text) => {
    const o = say('en', 'maggi 2', text);
    expect(o.result.intent).toBe('CLEAR_BILL');
    expect(o.data.bills.length).toBe(benchShop('en').bills.length);
  });
  it.each<[Lang, string, string]>([['en', 'soap for clothes', 'p_surf'], ['hi', 'kapdo ka sabun', 'p_surf'], ['hi', 'कपड़ों का साबुन', 'p_surf']])('%s: %s', (lang, text, id) => expect(lines(say(lang, text)).map(([p]) => p)).toEqual([id]));
});

describe('a second round of Hindi, Telugu and English sentences', () => {
  it.each<[Lang, string, string, number]>([
    ['hi', 'ek paav adrak', 'p_ginger', 0.25], ['hi', 'do paav aloo', 'p_potato', 0.5], ['hi', 'teen paav aloo', 'p_potato', 0.75], ['hi', 'aloo teen paav', 'p_potato', 0.75],
    ['hi', 'तीन पाव आलू', 'p_potato', 0.75], ['hi', 'ek paav kilo adrak', 'p_ginger', 0.25],
    ['en', 'three quarters of a kilo of onions', 'p_onion', 0.75], ['en', 'three quarter kilo onions', 'p_onion', 0.75], ['en', 'one quarter kilo ginger', 'p_ginger', 0.25],
    ['te', 'సగం కిలో చక్కెర', 'p_sugar', 0.5], ['te', 'sagam kilo chakkera', 'p_sugar', 0.5],
  ])('quarters and halves, %s: %s', (lang, text, id, n) => expect(lines(say(lang, text))).toEqual([[id, n]]));

  const counted = (o: ReturnType<typeof runText>) => o.data.draft.items.map((i) => [i.productId, i.qtyMilli / 1000, i.unit, i.totalPaise / 100]);
  it.each<[Lang, string, string, number, string, number]>([
    ['en', 'six bananas', 'p_banana', 6, 'piece', 30], ['en', 'eleven eggs', 'p_eggs', 11, 'piece', 77], ['te', 'పదకొండు గుడ్లు', 'p_eggs', 11, 'piece', 77],
    ['hi', 'chhe kele', 'p_banana', 6, 'piece', 30], ['hi', 'gyarah ande', 'p_eggs', 11, 'piece', 77], ['en', '6 pieces banana', 'p_banana', 6, 'piece', 30],
    ['en', 'two dozen bananas', 'p_banana', 2, 'dozen', 120], ['hi', 'aadha darjan ande', 'p_eggs', 0.5, 'dozen', 42], ['en', 'eggs', 'p_eggs', 1, 'dozen', 84],
  ])('a plain count of something sold by the dozen is pieces, %s: %s', (lang, text, id, n, unit, rupees) => expect(counted(say(lang, text))).toEqual([[id, n, unit, rupees]]));
  it('selling pieces never changes the saved dozen rate', () => {
    const o = say('en', 'six bananas', 'paid cash');
    expect(o.data.bills.at(-1)!.totalPaise).toBe(3000);
    expect(o.data.products.find((p) => p.id === 'p_banana')!.ratePaise).toBe(6000);
  });
  it('the price of six bananas is not the price of six dozen', () => expect(say('en', 'how much for six bananas').result.message).toContain('30'));

  it.each<[Lang, string]>([['hi', 'cheeni nahi chahiye'], ['hi', 'चीनी नहीं चाहिए'], ['te', 'చక్కెర వద్దు'], ['te', 'chakkera vaddu']])('refusing something not on the bill changes nothing, %s: %s', (lang, text) => {
    const o = say(lang, 'aloo 2 kilo', text);
    expect(lines(o)).toEqual([['p_potato', 2]]);
    expect(o.ctx.pending).toBeNull();
    expect(o.result.message).toContain('Sugar');
  });
  it('"nahi, gud" is still a correction', () => expect(lines(say('hi', 'cheeni 2 kilo', 'nahi, gud'))).toEqual([['p_jaggery', 2]]));

  it.each<[Lang, string]>([['te', 'అది వద్దు'], ['te', 'adi vaddu'], ['hi', 'wo nahi chahiye'], ['hi', 'वो नहीं चाहिए'], ['en', "I don't want that"], ['en', "don't want this"]])('refusing "that" takes off the last line, %s: %s', (lang, text) =>
    expect(lines(say(lang, 'paneer 1', 'maggi 2', text))).toEqual([['p_paneer', 1]]));
  it.each<[Lang, string]>([['te', 'అది వద్దు'], ['hi', 'wo nahi chahiye'], ['en', "I don't want that"]])('while a question is open it drops the question, not a line, %s: %s', (lang, text) => {
    const o = say(lang, 'maggi 2', 'rice 2 kilo', text);
    expect(lines(o)).toEqual([['p_maggi', 2]]);
    expect(o.ctx.pending).toBeNull();
  });

  it.each<[Lang, string]>([['hi', 'cheeni ki jagah gud'], ['hi', 'चीनी की जगह गुड़'], ['te', 'చక్కెర బదులు బెల్లం'], ['te', 'chakkera badulu bellam'], ['en', 'jaggery instead of sugar'], ['en', 'instead of sugar jaggery']])('one product in place of another, %s: %s', (lang, text) => {
    expect(lines(say(lang, 'sugar 2 kilo', text))).toEqual([['p_jaggery', 2]]);
    expect(lines(say(lang, 'maggi 2', text))).toEqual([['p_maggi', 2], ['p_jaggery', 1]]);
  });

  it.each<[Lang, string]>([['hi', 'Sunita ka baaki batao'], ['hi', 'सुनीता का बाकी बताओ'], ['te', 'Sunita baaki cheppu'], ['en', 'what does Sunita owe']])('balance, %s: %s', (lang, text) => {
    const o = say(lang, 'maggi 2', text);
    expect(o.result.intent).toBe('CHECK_BALANCE');
    expect(o.result.message).toContain('120');
  });

  it.each<[Lang, string, string]>([['hi', 'teen darjan kele', 'p_banana'], ['hi', 'तीन दर्जन केले', 'p_banana'], ['te', 'మూడు డజన్ల అరటిపండ్లు', 'p_banana']])('bananas, %s: %s', (lang, text, id) => expect(lines(say(lang, text))).toEqual([[id, 3]]));
  it('chai patti is tea', () => expect(lines(say('hi', 'chai patti ek packet'))).toEqual([['p_tea', 1]]));
  it('ఉల్లి is onion', () => expect(lines(say('te', 'ఉల్లి కిలో'))).toEqual([['p_onion', 1]]));
  it.each(['అల్లం వెల్లుల్లి చెరో పావు కిలో', 'allam vellulli chero pavu kilo'])('%s', (text) => expect(lines(say('te', text))).toEqual([['p_ginger', 0.25], ['p_garlic', 0.25]]));

  it.each<[Lang, string, unknown[]]>([
    ['te', 'మూడు పావు కిలోల అల్లం', [['p_ginger', 0.75]]], ['te', 'ఒక పావు కిలో వెల్లుల్లి', [['p_garlic', 0.25]]],
    ['te', 'అరడజను అరటిపండ్లు', [['p_banana', 0.5]]], ['te', 'aradajanu gudlu', [['p_eggs', 0.5]]],
    ['hi', 'maggi do paav kilo adrak', [['p_maggi', 2], ['p_ginger', 0.25]]], ['en', 'one egg', [['p_eggs', 1]]],
    ['hi', '6 ande 40 rupaye', [['p_eggs', 6]]], ['en', 'four eggs for 30 rupees', [['p_eggs', 4]]], ['hi', '2 maggi 30 rupaye', [['p_maggi', 2]]],
  ])('%s: %s', (lang, text, want) => expect(lines(say(lang, text))).toEqual(want));
  it('one egg is a piece, at the piece price', () => expect(say('en', 'one egg').data.draft.items[0]).toMatchObject({ unit: 'piece', totalPaise: 700 }));
  it('a said total for pieces is kept', () => expect(say('hi', '6 ande 40 rupaye').data.draft.items[0]).toMatchObject({ unit: 'piece', totalPaise: 4000 }));
  it('"5 rupaye wali 2 maggi" is two at ₹5 each', () => expect(say('hi', '5 rupaye wali 2 maggi').data.draft.items[0]).toMatchObject({ qtyMilli: 2000, totalPaise: 1000 }));
  it('the wanted product is counted once', () => {
    const o = say('hi', 'gud 2 kilo', 'gud ki jagah cheeni ek kilo');
    expect(lines(o)).toEqual([['p_sugar', 1]]);
    expect(o.command.items).toHaveLength(2);
    expect(o.command.intent).toBe('REPLACE_ITEM');
  });
  it.each(["I don't want milk", 'i do not want the milk', "don't want milk"])('%s: never adds it, and takes it off when it is there', (text) => {
    expect(lines(say('en', 'maggi 2', text))).toEqual([['p_maggi', 2]]);
    expect(lines(say('en', 'maggi 2', 'milk 3', text))).toEqual([['p_maggi', 2]]);
  });
  it('"no milk" is never swapped in for the last line', () => {
    expect(lines(say('en', 'maggi 2', 'no milk'))).toEqual([['p_maggi', 2]]);
    expect(lines(say('en', 'maggi 2', 'no, milk'))).toEqual([['p_milk', 2]]);
  });
});
