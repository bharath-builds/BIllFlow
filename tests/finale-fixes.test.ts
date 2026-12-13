/**
 * Regression tests for the finale readiness fixes (docs/hackathon/FINALE_READINESS.md, bugs B1–B8) and the
 * money rules around them. Each block names the bug it guards.
 */
import { describe, expect, it } from 'vitest';
import { advanceOf, balanceOf, createCustomer, moveBillToCustomer, recordPayment, refundAdvance, reverseBill, LedgerError } from '../src/domain/ledger';
import { periodSummary } from '../src/domain/reports';
import { rememberRates } from '../src/domain/catalog';
import { parseSpokenNumber } from '../src/voice/numbers';
import { getLexicon } from '../src/voice/languages';
import { fresh, NOW, payable, say } from './helpers';
import type { Lang } from '../src/types';

const rateOf = (s: ReturnType<typeof fresh>, id: string) => s.data.products.find((p) => p.id === id)!.ratePaise;
const line = (s: ReturnType<typeof fresh>, id: string) => s.data.draft.items.find((i) => i.productId === id);

describe('B1/B2 amount billing: "50 ka cheeni" is ₹50 worth, at the shop rate, in every language', () => {
  // Cheeni is ₹45/kg in the demo catalogue: ₹50 buys 1.111 kg.
  it.each([
    ['hi', '50 ka cheeni'],
    ['hi', 'cheeni 50 rupaye ka'],
    ['hi', '50 rupaye ki cheeni'],
    ['hi', '₹50 ki cheeni'],
    ['hi', 'पचास का चीनी'],
    ['en', 'fifty rupees of sugar'],
    ['en', 'sugar for 50 rupees'],
    ['en', 'sugar for fifty'],
    ['te', '50 రూపాయల చక్కెర'],
    ['te', 'చక్కెర 50 రూపాయలకు'],
  ] as [Lang, string][])('%s: "%s"', (lang, text) => {
    const r = say(fresh(lang), text);
    const l = line(r.state, 'p_cheeni');
    expect(l, r.last.message).toBeDefined();
    expect(l!.totalPaise).toBe(5000);
    expect(l!.ratePaise).toBe(4500);
    expect(l!.qtyMilli).toBe(1111);
    expect(l!.rateFrom).toBe('amount');
    expect(payable(r.state)).toBe(5000);
  });

  it('saving an amount line never changes the catalogue rate', () => {
    const r = say(fresh(), '50 ka cheeni', 'cash');
    expect(r.last.intent).toBe('SAVE_CASH_BILL');
    expect(rateOf(r.state, 'p_cheeni')).toBe(4500);
    expect(r.state.data.bills.at(-1)!.totalPaise).toBe(5000);
  });

  it('counted goods: a whole number is added, otherwise "how many?" is asked', () => {
    // Biscuit is ₹10 a packet.
    let r = say(fresh(), '30 ka biscuit');
    expect(line(r.state, 'p_biscuit')).toMatchObject({ qtyMilli: 3000, totalPaise: 3000, ratePaise: 1000 });
    r = say(fresh(), '25 ka biscuit');
    expect(r.state.ctx.pending?.kind).toBe('need_qty');
    expect(r.state.data.draft.items).toHaveLength(0);
    r = say(r.state, 'do');
    expect(line(r.state, 'p_biscuit')).toMatchObject({ qtyMilli: 2000, totalPaise: 2500, rateFrom: 'amount' });
    expect(r.state.ctx.pending).toBeNull();
  });

  it('a product with no rate asks for it, then adds the amount’s worth and keeps the total', () => {
    let s = fresh();
    s = { ...s, data: { ...s.data, products: s.data.products.map((p) => (p.id === 'p_cheeni' ? { ...p, ratePaise: null } : p)) } };
    let r = say(s, '50 ka cheeni');
    expect(r.state.ctx.pending?.kind).toBe('need_rate');
    r = say(r.state, '40 rupaye kilo');
    expect(line(r.state, 'p_cheeni')).toMatchObject({ qtyMilli: 1250, totalPaise: 5000, ratePaise: 4000 });
  });

  it('a quantity with a line total ("daal 2 kilo 200") bills ₹200 and keeps the catalogue at ₹90', () => {
    const r = say(fresh(), 'daal 2 kilo 200', 'cash');
    expect(r.state.data.bills.at(-1)!.totalPaise).toBe(20000);
    expect(rateOf(r.state, 'p_daal')).toBe(9000);
  });

  it('rememberRates: derived and amount rates never overwrite a catalogue price', () => {
    const products = fresh().data.products;
    const items = [
      { id: 'a', productId: 'p_daal', name: 'Daal', qtyMilli: 2000, unit: 'kg' as const, ratePaise: 10000, totalPaise: 20000, rateFrom: 'derived' as const },
      { id: 'b', productId: 'p_cheeni', name: 'Cheeni', qtyMilli: 1111, unit: 'kg' as const, ratePaise: 9999, totalPaise: 5000, rateFrom: 'amount' as const },
      { id: 'c', productId: 'p_atta', name: 'Atta', qtyMilli: 1000, unit: 'kg' as const, ratePaise: 4200, totalPaise: 4200 },
    ];
    const next = rememberRates(products, items, NOW);
    expect(next.find((p) => p.id === 'p_daal')!.ratePaise).toBe(9000);
    expect(next.find((p) => p.id === 'p_cheeni')!.ratePaise).toBe(4500);
    // A rate said as a rate still updates (and the executor announces it on save).
    expect(next.find((p) => p.id === 'p_atta')!.ratePaise).toBe(4200);
  });
});

describe('B3 fractions: deterministic quantities', () => {
  const hi = getLexicon('hi');
  const en = getLexicon('en');
  it.each([
    ['dhai', 2.5], ['saadhe teen', 3.5], ['dedh', 1.5], ['aadha', 0.5], ['sava teen', 3.25], ['paune teen', 2.75],
  ] as [string, number][])('hi "%s" = %d', (text, value) => {
    expect(parseSpokenNumber(text, hi)).toBe(value);
  });
  it.each([
    ['two and a half', 2.5], ['one and a quarter', 1.25], ['three and half', 3.5], ['two', 2],
  ] as [string, number][])('en "%s" = %d', (text, value) => {
    expect(parseSpokenNumber(text, en)).toBe(value);
  });
  it.each([
    ['hi', 'sava kilo cheeni', 1250, 5625],
    ['hi', 'paune kilo cheeni', 750, 3375],
    ['hi', 'sava do kilo chawal', 2250, 13500],
    ['hi', 'paune do kilo atta', 1750, 7000],
    ['hi', 'dhai kilo chawal', 2500, 15000],
    ['en', 'two and a half kilo rice', 2500, 15000],
    ['en', 'one and a quarter kg sugar', 1250, 5625],
  ] as [Lang, string, number, number][])('%s "%s"', (lang, text, qty, total) => {
    const r = say(fresh(lang), text);
    expect(r.state.data.draft.items[0]).toMatchObject({ qtyMilli: qty, totalPaise: total });
  });
  it('Hindi "aur" still separates items ("chawal 2 aur aadha kilo cheeni")', () => {
    const r = say(fresh(), 'chawal 2 kilo aur aadha kilo cheeni');
    expect(line(r.state, 'p_chawal')?.qtyMilli).toBe(2000);
    expect(line(r.state, 'p_cheeni')?.qtyMilli).toBe(500);
  });
});

describe('sanity checks: an unusually large line is read back before it counts', () => {
  it('"150 litre tel" asks, and is not saved until confirmed', () => {
    let r = say(fresh(), '150 litre tel');
    expect(r.state.ctx.pending).toMatchObject({ kind: 'confirm_uncertain', large: true });
    expect(r.last.message).toMatch(/150 litre/);
    // Saving now is blocked by the same check.
    const before = r.state.data.bills.length;
    r = say(r.state, 'cash');
    expect(r.state.data.bills).toHaveLength(before);
    r = say(r.state, 'haan');
    expect(line(r.state, 'p_tel')?.uncertain).toBeUndefined();
  });
  it('"nahi" removes the large line', () => {
    const r = say(fresh(), '150 litre tel', 'nahi');
    expect(r.state.data.draft.items).toHaveLength(0);
  });
  it('ordinary quantities do not ask', () => {
    const r = say(fresh(), 'tel 5 litre', 'chawal 25 kilo');
    expect(r.state.ctx.pending).toBeNull();
  });
});

describe('B4 repeat: "dobara bolo" says the last reply again and changes nothing', () => {
  it.each([['hi', 'dobara bolo'], ['hi', 'फिर से बोलो'], ['en', 'say that again'], ['en', 'repeat'], ['te', 'మళ్ళీ చెప్పు']] as [Lang, string][])('%s: "%s"', (lang, text) => {
    const first = say(fresh(lang), 'daal 2 kilo');
    const r = say(first.state, text);
    expect(r.last.intent).toBe('REPEAT');
    expect(r.last.message).toBe(first.last.message);
    expect(r.state.data).toBe(first.state.data);
  });
  it('repeating a question keeps the question open', () => {
    const first = say(fresh(), 'Ramesh ne 100 diye');
    expect(first.state.ctx.pending?.kind).toBe('confirm_payment');
    const r = say(first.state, 'dobara bolo');
    expect(r.state.ctx.pending?.kind).toBe('confirm_payment');
    expect(r.last.message).toBe(first.last.message);
  });
  it('"ek aur" still adds one more', () => {
    const r = say(fresh(), 'daal 2 kilo', 'ek aur');
    expect(line(r.state, 'p_daal')?.qtyMilli).toBe(3000);
  });
});

describe('confirmation gate: finishing the list is not a payment', () => {
  it.each([['hi', 'bas'], ['hi', 'ho gaya'], ['en', 'done'], ['en', "that's all"], ['te', 'అంతే']] as [Lang, string][])('%s: "%s" reads the total and saves nothing', (lang, text) => {
    const r = say(fresh(lang), lang === 'en' ? '2 kilo rice' : 'chawal 2 kilo', text);
    expect(['FINISH_BILL', 'CONFIRM']).toContain(r.last.intent);
    expect(r.state.ctx.pending?.kind).toBe('confirm_save');
    expect(r.state.data.bills.length).toBe(fresh(lang).data.bills.length);
  });
  it('"haan" after the total saves cash; "UPI" saves UPI; a customer name goes to udhaar (asked)', () => {
    const base = fresh().data.bills.length;
    let r = say(fresh(), 'chawal 2 kilo', 'bas', 'haan');
    expect(r.state.data.bills).toHaveLength(base + 1);
    expect(r.state.data.bills.at(-1)!.method).toBe('cash');
    r = say(fresh(), 'chawal 2 kilo', 'bas', 'UPI');
    expect(r.state.data.bills.at(-1)!.method).toBe('upi');
    r = say(fresh(), 'chawal 2 kilo', 'bas', 'Ramesh ke khate mein');
    expect(r.state.ctx.pending?.kind).toBe('confirm_credit');
    expect(r.state.data.bills).toHaveLength(base);
  });
  it('a bill changed after the total was read is not saved by the old "haan"', () => {
    const r = say(fresh(), 'chawal 2 kilo', 'bas', 'cheeni 1 kilo', 'haan');
    expect(r.state.data.bills).toHaveLength(fresh().data.bills.length);
  });
  it('"nahi" after the total keeps the bill open', () => {
    const r = say(fresh(), 'chawal 2 kilo', 'bas', 'nahi');
    expect(r.state.data.draft.items).toHaveLength(1);
    expect(r.state.ctx.pending).toBeNull();
  });
});

describe('negative and invalid amounts are refused', () => {
  it.each(['Ramesh ne -50 diye', 'minus 50 cheeni', 'माइनस 50 रुपये', '-200 discount'])('"%s"', (text) => {
    const s = fresh();
    const r = say(s, text);
    expect(r.last.tone).toBe('error');
    expect(r.state.data).toBe(s.data);
    expect(r.state.ctx.pending).toBeNull();
  });
});

describe('B7 repayments: cash and UPI counted separately', () => {
  it('voice: "UPI se" is recorded as UPI, plain "diye" as cash', () => {
    let r = say(fresh(), 'Ramesh ne UPI se 100 diye', 'haan');
    expect(r.state.data.payments.at(-1)!.method).toBe('upi');
    r = say(r.state, 'Ramesh ne 50 diye', 'haan');
    expect(r.state.data.payments.at(-1)!.method).toBe('cash');
    const s = periodSummary(r.state.data, 'today', NOW);
    expect(s.upiRepaymentsPaise).toBe(10000);
    expect(s.cashRepaymentsPaise).toBe(5000);
    // Cash in the drawer counts only the cash repayment; UPI goes to the bank.
    expect(s.cashReceivedPaise).toBe(s.cashSalesPaise + 5000);
    expect(s.upiReceivedPaise).toBe(s.upiSalesPaise + 10000);
  });
  it('the question says how it came in', () => {
    const r = say(fresh(), 'Ramesh ne PhonePe se 100 diye');
    expect(r.last.message).toMatch(/UPI/);
    expect(r.state.ctx.pending).toMatchObject({ kind: 'confirm_payment', method: 'upi' });
  });
});

describe('B8 advances and refunds: an auditable ledger after reversals and moves', () => {
  const udhaarThenRepaid = () => {
    // A new customer, Suresh: a ₹180 udhaar bill, then ₹180 repaid.
    const s0 = fresh();
    const c = createCustomer(s0.data, 'Suresh', null, NOW);
    let r = say({ ...s0, data: c.data }, 'daal 2 kilo', 'Suresh ke khate mein', 'haan');
    r = say(r.state, 'Suresh ne 180 diye', 'haan');
    return r;
  };
  it('reversing a repaid udhaar bill leaves an advance, and says so', () => {
    const r0 = udhaarThenRepaid();
    const sid = r0.state.data.customers.find((c) => c.name.startsWith('Suresh'))!.id;
    expect(balanceOf(r0.state.data.ledger, sid)).toBe(0);
    const r = say(r0.state, 'pichla bill cancel karo', 'haan');
    expect(advanceOf(r.state.data.ledger, sid)).toBe(18000);
    expect(r.last.message).toMatch(/advance/i);
  });
  it('a refund asks first, records a refund entry and brings the advance down', () => {
    const r0 = say(udhaarThenRepaid().state, 'pichla bill cancel karo', 'haan');
    const sid = r0.state.data.customers.find((c) => c.name.startsWith('Suresh'))!.id;
    let r = say(r0.state, 'Suresh ko 100 wapas diye');
    expect(r.state.ctx.pending).toMatchObject({ kind: 'confirm_refund', amountPaise: 10000, method: 'cash' });
    expect(r.state.data.ledger).toBe(r0.state.data.ledger);
    r = say(r.state, 'haan');
    expect(advanceOf(r.state.data.ledger, sid)).toBe(8000);
    const entry = r.state.data.ledger.at(-1)!;
    expect(entry).toMatchObject({ kind: 'refund', amountPaise: 10000, method: 'cash' });
    // The drawer count goes down by the cash refund.
    const s = periodSummary(r.state.data, 'today', NOW);
    expect(s.cashRefundsPaise).toBe(10000);
  });
  it('a refund larger than the advance, or with no advance, is refused', () => {
    const r0 = say(udhaarThenRepaid().state, 'pichla bill cancel karo', 'haan');
    expect(say(r0.state, 'Suresh ko 500 wapas diye').state.ctx.pending).toBeNull();
    const none = say(fresh(), 'Ramesh ko 50 wapas diye');
    expect(none.state.ctx.pending).toBeNull();
    expect(none.last.intent).toBe('RECORD_REFUND');
  });
  it('ledger rules', () => {
    const s = fresh();
    expect(() => refundAdvance(s.data, 'cust_ramesh', 100, NOW)).toThrow(LedgerError);
    const r = recordPayment(s.data, 'cust_ramesh', 1000, NOW, 'upi');
    expect(r.payment.method).toBe('upi');
    expect(() => recordPayment(s.data, 'cust_ramesh', -100, NOW)).toThrow(LedgerError);
  });
  it('a moved udhaar bill keeps its original date (reports stay on that day)', () => {
    const r = say(fresh(), 'daal 2 kilo', 'Sunita ke khate mein', 'haan');
    const bill = r.state.data.bills.at(-1)!;
    expect(bill.customerId).toBe('cust_sunita');
    const moved = moveBillToCustomer(r.state.data, bill.id, 'cust_ramesh', NOW + 86_400_000 * 3);
    expect(moved.bill.createdAt).toBe(bill.createdAt);
    const after = reverseBill(moved.data, moved.bill.id, NOW + 86_400_000 * 4);
    expect(after.bills.find((b) => b.id === moved.bill.id)!.voidedAt).toBeDefined();
  });
});

describe('conversation: replies that are not billing', () => {
  it.each([
    ['hi', 'namaste', 'GREETING'], ['hi', 'shukriya', 'THANKS'], ['hi', 'ek minute', 'PAUSE'], ['hi', 'pichla bill dikhao', 'SHOW_LAST_BILL'],
    ['en', 'hello', 'GREETING'], ['en', 'thank you', 'THANKS'], ['en', 'show the last bill', 'SHOW_LAST_BILL'],
    ['te', 'నమస్తే', 'GREETING'], ['te', 'ధన్యవాదాలు', 'THANKS'], ['te', 'చివరి బిల్లు', 'SHOW_LAST_BILL'],
    ['hi', 'Ramesh ko 500 bhej do', 'UNSUPPORTED'], ['hi', 'gaana sunao', 'UNSUPPORTED'], ['hi', 'sab delete kar do', 'UNSUPPORTED'], ['en', 'play a song', 'UNSUPPORTED'],
  ] as [Lang, string, string][])('%s: "%s" → %s, nothing changes', (lang, text, intent) => {
    const s = fresh(lang);
    const r = say(s, text);
    expect(r.last.intent).toBe(intent);
    expect(r.state.data).toBe(s.data);
    expect(r.last.message.length).toBeGreaterThan(5);
  });
  it('a greeting does not cancel an open question', () => {
    const r = say(fresh(), 'Ramesh ne 100 diye', 'namaste');
    expect(r.state.ctx.pending?.kind).toBe('confirm_payment');
  });
  it('"kaise?" explains how a line was worked out', () => {
    const r = say(fresh(), '50 ka cheeni', 'kaise');
    expect(r.last.intent).toBe('EXPLAIN');
    expect(r.last.message).toMatch(/50/);
    expect(r.last.message).toMatch(/45/);
  });
});
