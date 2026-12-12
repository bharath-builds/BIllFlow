/**
 * The six risks named before the finale freeze. Sentences here are written fresh: none is taken from
 * tests/fixtures/r1eval (the independent evaluation set), which must not be tuned against.
 */
import { describe, expect, it } from 'vitest';
import { assist } from '../src/assistant/assist';
import type { ChatMessage, LlmProvider } from '../src/assistant/llm';
import { emptyContext, type ExecState } from '../src/state/executor';
import { benchShop } from './fixtures/understanding/shop';
import { fresh, say } from './helpers';

const lines = (s: ExecState) => s.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]);

describe('1. price and stock questions never change an open bill', () => {
  const asks: [Parameters<typeof fresh>[0], string][] = [
    ['hi', 'चीनी किलो कितना'],
    ['hi', 'chawal ka bhav kya chal raha'],
    ['hi', 'ghee hai kya'],
    ['hi', 'anda milega'],
    ['en', 'do you have bread'],
    ['te', 'పంచదార కిలో ఎంత'],
    ['ta', 'சர்க்கரை கிலோ எவ்வளவு'],
    ['mr', 'साखर आहे का'],
    ['bn', 'চিনি কেজি কত'],
  ];
  it.each(asks)('%s: %s', (lang, line) => {
    const before = say(fresh(lang), 'atta 1 kilo').state;
    const after = say(before, line).state;
    expect(lines(after)).toEqual(lines(before));
    expect(after.data.bills.length).toBe(before.data.bills.length);
    expect(after.data.ledger.length).toBe(before.data.ledger.length);
  });
  it('a question with a quantity is still an order', () => {
    expect(lines(say(fresh('hi'), 'maggi hai kya teen packet chahiye').state)).toContainEqual(['Maggi', 3]);
    expect(lines(say(fresh('hi'), 'tel hai na? ek litre de do').state)).toContainEqual(['Tel', 1]);
  });
});

describe('2. half cash, half credit is a correct split or a question, never full credit', () => {
  it('Hindi: half the bill now, half on the account, asked first', () => {
    const r = say(fresh('hi'), 'daal 2 kilo', 'aadha nakad aadha Sunita ke khate mein');
    expect(r.state.ctx.pending?.kind).toBe('confirm_split');
    const saved = say(r.state, 'haan').state;
    const bill = saved.data.bills.at(-1)!;
    expect(bill.split).toMatchObject({ cashPaise: 9000, creditPaise: 9000 });
  });
  it('English and Telugu say both halves', () => {
    expect(say(fresh('en'), 'dal 2 kg', "half cash and half on Sunita's account").last.message).toMatch(/90 rupees.*90 rupees/);
    expect(say(fresh('te'), 'పప్పు 2 కిలోలు', 'సగం నగదు సగం సునీత ఖాతాలో').state.ctx.pending?.kind).toBe('confirm_split');
  });
  it('half cash, half UPI is 90 + 90, never ₹0.50', () => {
    const bill = say(fresh('en'), 'dal 2 kg', 'half cash and the other half by UPI').state.data.bills.at(-1)!;
    expect(bill.split).toMatchObject({ cashPaise: 9000, upiPaise: 9000 });
  });
  it('"half on account" with the other half unclear saves nothing', () => {
    const r = say(fresh('hi'), 'daal 2 kilo', 'aadha Ramesh ke udhaar mein');
    expect(r.state.ctx.pending).toBeFalsy();
    expect(r.state.data.bills.length).toBe(fresh('hi').data.bills.length);
  });
  it('"aadha kilo" is still half a kilo on credit', () => {
    expect(lines(say(fresh('hi'), 'aadha kilo cheeni Sunita ke khate mein').state)).toEqual([['Cheeni', 0.5]]);
  });
});

class WrongQtyLlm implements LlmProvider {
  readonly name = 'wrong-qty';
  constructor(private productId: string) {}
  async health() {
    return true;
  }
  async completeJson(_m: ChatMessage[]) {
    return { action: 'add_items', items: [{ productId: this.productId, qty: 5, unit: 'kg', price: null, priceKind: null }] };
  }
}

describe('3. the local AI never overrides a quantity or amount the parser heard', () => {
  it('a heard quantity is kept when the AI picks the product', async () => {
    const s: ExecState = { data: benchShop('hi'), ctx: emptyContext() };
    const o = await assist(s, 'sava kilo shakkar tol dena bhai', { llm: new WrongQtyLlm('p1'), now: 5_000 });
    const added = o.data.draft.items.concat(o.ctx.pending?.kind === 'choose_product' ? [] : []);
    const qty = added[0]?.qtyMilli ?? (o.ctx.pending && 'parsed' in o.ctx.pending ? o.ctx.pending.parsed.qtyMilli : null);
    expect(qty).toBe(1250);
  });
});

describe('3b. Telugu "rupayala" is an amount, not a quantity', () => {
  it('"iravai rupayala Surf Excel" asks how many for ₹20, never 20 packets', () => {
    const o = say({ data: benchShop('te'), ctx: emptyContext() }, 'iravai rupayala Surf Excel');
    expect(o.state.data.draft.items).toHaveLength(0);
    expect(o.last.message).toMatch(/20/);
  });
});

describe('4. requests BillFlow does not do get no product guesses', () => {
  const asks: [Parameters<typeof fresh>[0], string][] = [
    ['hi', 'koi purana gaana bajao'],
    ['te', 'ఒక పాట పాడు'],
    ['te', 'సినిమా పెట్టు'],
    ['en', 'play some music please'],
    ['ta', 'ஒரு பாட்டு போடு'],
    ['hi', 'aaj ki khabar sunao'],
  ];
  it.each(asks)('%s: %s', (lang, line) => {
    const r = say(fresh(lang), line);
    expect(r.last.intent).toBe('UNSUPPORTED');
    expect(r.state.ctx.pending).toBeFalsy();
    expect(r.state.data.draft.items).toHaveLength(0);
  });
});

describe('5. repeated corrections change the quantity', () => {
  it.each([
    ['hi', ['chawal 3 kilo', 'nahi nahi teen nahi, char'], 'Chawal', 4],
    ['hi', ['5 maggi', 'nahi nahi teen'], 'Maggi', 3],
    ['en', ['3 kg rice', 'no no, two kg'], 'Chawal', 2],
    ['te', ['మూడు కిలోలు బియ్యం', 'కాదు కాదు రెండు'], 'Chawal', 2],
  ] as const)('%s: %j', (lang, said, name, qty) => {
    const r = say(fresh(lang), ...said);
    expect(lines(r.state)).toEqual([[name, qty]]);
  });
  it('a plain "nahi" is still cancel, and changes nothing', () => {
    const r = say(fresh('hi'), 'chawal 3 kilo', 'nahi');
    expect(lines(r.state)).toEqual([['Chawal', 3]]);
  });
});

describe('6. absurd repayments are refused, never converted', () => {
  it.each([
    ['hi', 'Ramesh ne 20 crore diye'],
    ['hi', 'Ramesh ne 2000 rupaye diye'],
    ['en', 'Sunita paid 25000'],
    ['te', 'రమేష్ 5 లక్షలు ఇచ్చాడు'],
  ] as const)('%s: %s', (lang, line) => {
    const s = fresh(lang);
    const r = say(s, line, 'haan');
    expect(r.results[0].tone).toBe('error');
    expect(r.state.data.ledger).toHaveLength(s.data.ledger.length);
  });
  it('a payment within the balance still records', () => {
    const s = fresh('hi');
    expect(say(s, 'Ramesh ne 100 diye', 'haan').state.data.ledger).toHaveLength(s.data.ledger.length + 1);
  });
});

describe('hesitations and counter orders', () => {
  it('keeps pauses and connectors out of multi-item bills', () => {
    const r = say(fresh('hi'), 'uh, do kilo cheeni, saath mein ek kilo chawal');
    expect(lines(r.state)).toEqual([['Cheeni', 2], ['Chawal', 1]]);
    expect(r.state.ctx.pending).toBeNull();
  });
  it.each(['पौना किलो चावल', 'pauna kilo chawal'])('bills three quarters of a kilo for %s', (text) => {
    expect(lines(say(fresh('hi'), text).state)).toEqual([['Chawal', 0.75]]);
  });
  it('attaches the quantity after an availability question to the product', () => {
    expect(lines(say(fresh('hi'), 'maggi hai kya, char packet chahiye').state)).toEqual([['Maggi', 4]]);
  });
  it('keeps a weak suggestion out of the draft when a different item follows', () => {
    const s = { data: benchShop('te'), ctx: emptyContext() };
    const asked = say(s, 'రెండు హార్లిక్స్');
    expect(asked.state.ctx.pending?.kind).toBe('choose_product');
    expect(lines(asked.state)).toEqual([]);
    const next = say(asked.state, 'అర కిలో బెల్లం');
    expect(lines(next.state)).toEqual([['Jaggery', 0.5]]);
    expect(next.state.ctx.pending).toBeNull();
  });
});

it('a model consulted for a product choice cannot discount the bill', async () => {
  const s = say({ data: benchShop('te'), ctx: emptyContext() }, '2 maggi').state;
  const llm = { name: 'wrong-action', health: async () => true, completeJson: async () => ({ action: 'apply_discount', amount: 2, percent: null }) };
  const out = await assist(s, 'రెండు కిలో బియ్యం', { llm, consultOnQuestion: true });
  expect(out.ctx.pending?.kind).toBe('choose_product');
  expect(out.data.draft).toEqual(s.data.draft);
  expect(out.data.bills).toEqual(s.data.bills);
});

describe('7. "no, <product> <quantity>" corrects that line, it never removes it', () => {
  const order = (lang: Parameters<typeof fresh>[0], first: string) => say(fresh(lang), first).state;
  const rice = (s: ExecState) => s.data.draft.items.find((i) => i.name.toLowerCase().includes('chawal') || i.productId === 'p_rice');

  it.each([
    ['hi', 'nahi, chawal teen kilo'],
    ['hi', 'nahi chawal 3 kilo'],
    ['hi', 'नहीं, चावल तीन किलो'],
    ['hi', 'nahi nahi, teen kilo chawal'],
    ['en', 'no, rice 3 kg'],
    ['en', 'no no, 3 kilo rice'],
  ] as const)('%s: %s', (lang, text) => {
    const before = order(lang, 'do kilo chawal, ek Maggi aur aadha litre doodh');
    const r = say(before, text);
    expect(r.last.intent).toBe('UPDATE_QUANTITY');
    expect(rice(r.state)?.qtyMilli).toBe(3000);
    expect(r.state.data.draft.items).toHaveLength(3);
  });

  it.each([
    ['te', 'రెండు కిలో బియ్యం, ఒక మ్యాగీ', 'కాదు, బియ్యం మూడు కిలోలు'],
    ['ta', 'அரிசி 2 கிலோ, ஒரு மேகி', 'இல்ல, அரிசி 3 கிலோ'],
    ['mr', 'तांदूळ 2 किलो, एक मॅगी', 'नाही, तांदूळ 3 किलो'],
    ['bn', 'চাল 2 কেজি, একটা ম্যাগি', 'না, চাল 3 কেজি'],
  ] as const)('%s: %s → %s', (lang, first, text) => {
    const r = say(order(lang, first), text);
    expect(r.last.intent).toBe('UPDATE_QUANTITY');
    expect(rice(r.state)?.qtyMilli).toBe(3000);
    expect(r.state.data.draft.items).toHaveLength(2);
  });

  it('"chawal nahi chahiye" still removes rice', () => {
    const r = say(order('hi', 'do kilo chawal, ek Maggi'), 'chawal nahi chahiye');
    expect(r.last.intent).toBe('REMOVE_ITEM');
    expect(rice(r.state)).toBeUndefined();
  });

  it('"nahi, maggi" with Maggi already on the bill changes nothing and asks', () => {
    const before = order('hi', 'do kilo chawal, ek Maggi');
    const r = say(before, 'nahi, maggi do');
    expect(lines(r.state)).toEqual(lines(before));
    expect(r.last.tone).toBe('question');
  });

  it('"chawal nahi, cheeni" still replaces rice with sugar', () => {
    const r = say(order('hi', 'do kilo chawal'), 'chawal nahi, cheeni');
    expect(rice(r.state)).toBeUndefined();
    expect(r.state.data.draft.items.some((i) => i.name.toLowerCase().includes('cheeni'))).toBe(true);
  });
});

describe('8. any spelling of "khata ... mein dal do" puts the bill on the account, never adds dal', () => {
  const withNani = (lang: 'hi' | 'en') => say(say(say(fresh(lang), 'naya customer Nani').state, 'haan').state, 'do kilo chawal').state;
  it.each([
    'Nani ke katha mein dal do',
    'Nani ke khaata mein dal do',
    'Nani ke kahta mein daal do',
    'Nani ke kate mem dal do',
    'Nani ke katte me dal do',
    'Nani ke cutter mein dal do',
    'Nani ke khatha main dal dijiye',
    'नानी के कथा में दाल दो',
    'नानी के खाते mein dal do',
    'नानी के काते में डाल दो',
  ])('%s', (text) => {
    for (const lang of ['hi', 'en'] as const) {
      const r = say(withNani(lang), text);
      expect(r.last.intent).toBe('SAVE_CREDIT_BILL');
      expect(r.state.ctx.pending?.kind).toBe('confirm_credit');
      expect(r.state.data.draft.items.map((i) => i.name)).toEqual(['Chawal']);
    }
  });

  it.each(['dal 2 kilo', 'ek kilo daal', 'दाल एक किलो'])('"%s" still adds dal', (text) => {
    const r = say(fresh('hi'), text);
    expect(r.state.data.draft.items.some((i) => /dal|daal/i.test(i.name))).toBe(true);
  });
});
