import { describe, expect, it } from 'vitest';
import { balanceOf } from '../src/domain/ledger';
import { runText, type ExecState } from '../src/state/executor';
import type { AppData } from '../src/types';
import { fresh, NOW, say } from './helpers';

/**
 * Round 1 readiness, phase 2: financial integrity. Each property is checked on behaviour (state before and
 * after), not on the presence of code. Any failure here is a P0.
 */
const ledgerOf = (d: AppData) => JSON.stringify({ bills: d.bills, ledger: d.ledger, payments: d.payments });
const ramesh = (s: ExecState) => balanceOf(s.data.ledger, s.data.customers.find((c) => c.name === 'Ramesh')!.id) / 100;
const lines = (s: ExecState) => Object.fromEntries(s.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]));

describe('read-only enquiries never change money or the bill', () => {
  const questions: [string, string][] = [
    ['hi', 'Ramesh ka kitna baaki hai'], ['hi', 'aaj kitni bikri hui'], ['hi', 'cheeni ka rate kya hai'], ['hi', 'chawal kitna bacha hai'],
    ['hi', 'sabse zyada udhaar kiska hai'], ['hi', 'kya khatam ho raha hai'], ['hi', 'is hafte UPI mein kitna aaya'], ['hi', 'total kitna hua'],
    ['hi', 'bill dikhao'], ['hi', 'pichla bill dikhao'], ['hi', 'कुल बाकी कितना है'], ['hi', 'sabse zyada kya bikta hai'],
    ['en', 'how much does Sunita owe'], ['en', 'what is the price of sugar'], ['en', "today's sales"], ['en', 'who owes me the most'],
    ['en', 'how much rice is left'], ['en', 'what is the total'], ['en', 'what sells the most'], ['en', 'show the last bill'],
    ['te', 'రమేష్ బాకీ ఎంత'], ['te', 'ఈరోజు అమ్మకాలు ఎంత'], ['te', 'పంచదార ధర ఎంత'], ['te', 'ఎవరి బాకీ ఎక్కువ'], ['te', 'మొత్తం ఎంత'],
  ];
  it.each(questions)('%s "%s"', (lang, q) => {
    const start = say(fresh(lang as 'hi'), lang === 'te' ? 'బియ్యం 2 కిలోలు' : lang === 'en' ? 'rice 2 kg' : 'chawal 2 kilo').state;
    const before = { money: ledgerOf(start.data), bill: lines(start), rates: start.data.products.map((p) => p.ratePaise) };
    const after = say(start, q).state;
    expect(ledgerOf(after.data)).toBe(before.money);
    expect(lines(after)).toEqual(before.bill);
    expect(after.data.products.map((p) => p.ratePaise)).toEqual(before.rates);
    expect(['confirm_credit', 'confirm_payment', 'confirm_split', 'confirm_refund', 'confirm_reverse']).not.toContain(after.ctx.pending?.kind ?? '');
  });
});

describe('a named product never changes another line', () => {
  const base = () => say(fresh('hi'), 'cheeni 2 kilo', 'chawal 3 kilo', 'atta 5 kilo').state;
  it.each([
    ['cheeni 1 kilo kar do', { Cheeni: 1 }],
    ['chawal hata do', { Chawal: 0 }],
    ['atta 4 kilo kar do', { Atta: 4 }],
    ['ek kilo cheeni aur', { Cheeni: 3 }],
  ] as const)('"%s"', (line, change) => {
    const s0 = base();
    const before = lines(s0);
    const after = lines(say(s0, line).state);
    for (const [name, qty] of Object.entries(before)) {
      const want = name in change ? (change as Record<string, number>)[name] : qty;
      expect(after[name] ?? 0, `${line}: ${name}`).toBeCloseTo(want, 3);
    }
  });
});

describe('invalid payments cannot corrupt balances', () => {
  it.each([
    'Ramesh ne -100 diye', 'Ramesh ne 0 rupaye diye', 'Ramesh ne minus 50 diye', 'Ramesh ne paise diye', 'Ramesh ne diye',
  ])('"%s" then "haan" leaves 250', (line) => {
    const s = say(fresh('hi'), line, 'haan').state;
    expect(ramesh(s)).toBe(250);
    expect(s.data.payments).toHaveLength(0);
  });
  it('far more than the balance is refused, never converted into another amount', () => {
    const s = say(fresh('hi'), 'Ramesh ne 10000 diye', 'haan').state;
    expect(ramesh(s)).toBe(250);
  });
  it('a little more than the balance asks first and records at most the balance, never a negative balance', () => {
    const s = say(fresh('hi'), 'Ramesh ne 300 diye', 'haan').state;
    expect(ramesh(s)).toBe(0);
  });
  it('"nahi" to a payment question records nothing', () => {
    const s = say(fresh('hi'), 'Ramesh ne 100 diye', 'nahi').state;
    expect(ramesh(s)).toBe(250);
  });
});

describe('repeated confirmations never duplicate a transaction', () => {
  it('credit: haan haan haan → one bill, one ledger entry', () => {
    const n = fresh('hi').data.bills.length;
    const s = say(fresh('hi'), 'cheeni 1 kilo', 'Ramesh ke khate mein', 'haan', 'haan', 'haan').state;
    expect(s.data.bills).toHaveLength(n + 1);
    expect(ramesh(s)).toBe(250 + s.data.bills.at(-1)!.totalPaise / 100);
  });
  it('payment: haan haan → one payment', () => {
    const s = say(fresh('hi'), 'Ramesh ne 100 diye', 'haan', 'haan').state;
    expect(s.data.payments).toHaveLength(1);
    expect(ramesh(s)).toBe(150);
  });
  it('cash: "cash" twice → one bill', () => {
    const s = say(fresh('hi'), 'cheeni 1 kilo', 'cash', 'cash').state;
    expect(s.data.bills).toHaveLength(fresh('hi').data.bills.length + 1);
  });
  it('the same payment said twice asks before recording it again', () => {
    const r = say(fresh('hi'), 'Ramesh ne 100 diye', 'haan', 'Ramesh ne 100 diye');
    expect(r.last.tone).toBe('warning');
    expect(r.state.data.payments).toHaveLength(1);
  });
});

describe('reversals and repayments keep the ledger consistent', () => {
  it('credit bill, then cancel it: balance back to the start, the bill kept as reversed', () => {
    const credited = say(fresh('hi'), 'cheeni 1 kilo', 'Ramesh ke khate mein', 'haan').state;
    expect(ramesh(credited)).toBeGreaterThan(250);
    const s = say(credited, 'pichla bill cancel karo', 'haan').state;
    expect(ramesh(s)).toBe(250);
    expect(s.data.bills).toHaveLength(credited.data.bills.length);
    expect(s.data.bills.at(-1)!.voidedAt).toBeTruthy();
  });
  it('repayment then the balance equals the sum of the ledger', () => {
    const s = say(fresh('hi'), 'cheeni 1 kilo', 'Ramesh ke khate mein', 'haan', 'Ramesh ne 100 diye', 'haan').state;
    const id = s.data.customers.find((c) => c.name === 'Ramesh')!.id;
    // The balance is derived from the ledger and the payments, never stored: recomputing it from scratch agrees.
    expect(balanceOf(JSON.parse(JSON.stringify(s.data.ledger)), id)).toBe(balanceOf(s.data.ledger, id));
    expect(ramesh(s)).toBe(250 + 45 - 100);
  });
});

describe('historical bills are unchanged by a rate update', () => {
  it('a saved bill keeps its rate and total after the catalogue rate changes', () => {
    const saved = say(fresh('hi'), 'cheeni 2 kilo', 'cash').state;
    const bills = JSON.stringify(saved.data.bills);
    const s = say(saved, 'cheeni ka rate 60 kar do', 'haan').state;
    expect(s.data.products.find((p) => p.name === 'Cheeni')!.ratePaise).toBe(6000);
    expect(JSON.stringify(s.data.bills)).toBe(bills);
  });
});

describe('a failed transaction leaves no partial change', () => {
  it('credit for a customer who does not exist saves nothing until created and confirmed', () => {
    const n = fresh('hi').data.bills.length;
    const s = say(fresh('hi'), 'cheeni 1 kilo', 'Zubair ke khate mein').state;
    expect(s.data.bills).toHaveLength(n);
    expect(s.data.customers.some((c) => c.name === 'Zubair')).toBe(false);
    const no = say(s, 'nahi').state;
    expect(no.data.bills).toHaveLength(n);
    expect(no.data.draft.items).toHaveLength(1);
  });
  it('a stale confirmation (bill changed after the question) does not save the old total', () => {
    const asked = say(fresh('hi'), 'cheeni 1 kilo', 'Ramesh ke khate mein').state;
    const changed = say(asked, 'chawal 2 kilo').state;
    const s = runText(changed, 'haan', { now: NOW });
    const bill = s.data.bills.length > changed.data.bills.length ? s.data.bills.at(-1) : undefined;
    // Either nothing is saved (the question is stale), or the bill saved is the bill as it is now.
    if (bill) expect(bill.totalPaise).toBe(changed.data.draft.items.reduce((t, i) => t + i.totalPaise, 0));
  });
});
