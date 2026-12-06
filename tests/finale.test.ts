import { describe, expect, it } from 'vitest';
import { balanceOf, billParts, commitSplitBill, createCustomer, LedgerError, moveBillToCustomer, reverseBill, splitParts } from '../src/domain/ledger';
import { periodSummary, todaySummary } from '../src/domain/reports';
import { receiptText } from '../src/domain/receipt';
import { fromRows, toRows } from '../src/cloud/mapping';
import { fresh, NOW, payable, say } from './helpers';
import type { ExecState } from '../src/state/executor';

const withBill = (lang: 'hi' | 'en' | 'te' = 'hi') => say(fresh(lang), 'Daal 2 kilo 180, chawal 5 kilo 300').state; // ₹480

describe('split payment: part paid now, the rest on udhaar', () => {
  it('Hindi: asks with the full equation, saves bill + ledger together on yes', () => {
    let s = withBill();
    const before = balanceOf(s.data.ledger, 'cust_ramesh');
    let r = say(s, '100 cash mila, baaki Ramesh ke khate mein');
    s = r.state;
    expect(s.ctx.pending?.kind).toBe('confirm_split');
    expect(s.data.bills).toHaveLength(fresh().data.bills.length); // nothing saved before the yes
    expect(r.last.message).toContain('480 rupaye ka bill');
    expect(r.last.message).toContain('100 rupaye cash');
    expect(r.last.message).toContain('380 rupaye Ramesh');
    r = say(s, 'haan');
    s = r.state;
    const bill = s.data.bills[s.data.bills.length - 1];
    expect(bill.split).toEqual({ cashPaise: 10_000, upiPaise: 0, creditPaise: 38_000 });
    expect(bill.method).toBe('credit');
    expect(bill.customerId).toBe('cust_ramesh');
    expect(balanceOf(s.data.ledger, 'cust_ramesh')).toBe(before + 38_000);
    expect(s.data.ledger.filter((e) => e.billId === bill.id)).toHaveLength(1);
    expect(r.last.receiptBillId).toBe(bill.id);
    expect(payable(s)).toBe(0);
  });

  it('the brief example: "Ramesh ki bill 305, 100 cash mila, baaki udhaar" with an empty bill', () => {
    let s = fresh('hi');
    const before = balanceOf(s.data.ledger, 'cust_ramesh');
    s = say(s, 'Ramesh ki bill 305, 100 cash mila, baaki udhaar').state;
    expect(s.ctx.pending?.kind).toBe('confirm_split');
    s = say(s, 'haan').state;
    const bill = s.data.bills[s.data.bills.length - 1];
    expect(bill.totalPaise).toBe(30_500);
    expect(bill.split).toEqual({ cashPaise: 10_000, upiPaise: 0, creditPaise: 20_500 });
    expect(balanceOf(s.data.ledger, 'cust_ramesh')).toBe(before + 20_500);
  });

  it('English and Telugu phrasings', () => {
    const en = say(withBill('en'), '100 paid in cash, rest on Ramesh account', 'yes').state;
    expect(en.data.bills.at(-1)!.split).toEqual({ cashPaise: 10_000, upiPaise: 0, creditPaise: 38_000 });
    const te = say(withBill('te'), '100 nagadu ichcharu, migatha Ramesh khatalo', 'avunu').state;
    expect(te.data.bills.at(-1)!.split).toEqual({ cashPaise: 10_000, upiPaise: 0, creditPaise: 38_000 });
  });

  it('UPI now, udhaar for the rest', () => {
    const s = say(withBill(), '200 UPI se diye, baaki Ramesh ke khate mein', 'haan').state;
    expect(s.data.bills.at(-1)!.split).toEqual({ cashPaise: 0, upiPaise: 20_000, creditPaise: 28_000 });
  });

  it('cash + UPI needs no customer and saves at once', () => {
    const r = say(withBill(), '100 cash, baaki UPI');
    const bill = r.state.data.bills.at(-1)!;
    expect(bill.split).toEqual({ cashPaise: 10_000, upiPaise: 38_000, creditPaise: 0 });
    expect(bill.customerId).toBeNull();
    expect(r.last.message).toContain('100 rupaye cash aur 380 rupaye UPI');
  });

  it('refuses more than the bill, and a stated total that does not match', () => {
    let r = say(withBill(), '500 cash mila, baaki Ramesh ke khate mein');
    expect(r.last.tone).toBe('error');
    expect(r.state.ctx.pending).toBeNull();
    r = say(withBill(), 'bill 300 ka hai, 100 cash mila, baaki Ramesh ke khate mein');
    expect(r.last.tone).toBe('warning');
    expect(r.last.message).toContain('480');
  });

  it('a changed bill after the question is asked again', () => {
    let s = say(withBill(), '100 cash mila, baaki Ramesh ke khate mein').state;
    s = say(s, 'cheeni 1 kilo 45').state;
    // adding an item clears the open question: nothing is saved
    expect(s.data.bills.at(-1)!.split).toBeUndefined();
  });

  it('domain invariant: received + due = total, and overpayment is rejected', () => {
    expect(splitParts(30_500, { paidPaise: 10_000, paidMethod: 'cash', restMethod: 'credit' })).toEqual({ cashPaise: 10_000, upiPaise: 0, creditPaise: 20_500 });
    expect(() => splitParts(30_500, { paidPaise: 40_000, paidMethod: 'cash', restMethod: 'credit' })).toThrow(LedgerError);
    expect(() => commitSplitBill(withBill().data, { paidPaise: 100, paidMethod: 'cash', restMethod: 'credit', customerId: null }, NOW)).toThrow(LedgerError);
  });

  it('reversing a split bill takes only the udhaar part off the account', () => {
    let s = say(withBill(), '100 cash mila, baaki Ramesh ke khate mein', 'haan').state;
    const bill = s.data.bills.at(-1)!;
    const after = balanceOf(s.data.ledger, 'cust_ramesh');
    const data = reverseBill(s.data, bill.id, NOW, 'customer returned goods');
    expect(balanceOf(data.ledger, 'cust_ramesh')).toBe(after - 38_000);
    expect(data.bills.at(-1)!.voidReason).toBe('customer returned goods');
    s = { ...s, data };
    expect(todaySummary(s.data, NOW).salesPaise).toBe(0);
  });

  it('receipt and cloud backup keep the split', () => {
    const s = say(withBill(), '100 cash mila, baaki Ramesh ke khate mein', 'haan').state;
    const bill = s.data.bills.at(-1)!;
    const text = receiptText(s.data, bill.id)!;
    expect(text).toContain('Paid in cash ₹100');
    expect(text).toContain('On account (udhaar) ₹380: Ramesh');
    const back = fromRows(toRows(s.data, 'shop_1'), s.data.settings, NOW);
    expect(back.bills.find((b) => b.id === bill.id)!.split).toEqual(bill.split);
  });
});

describe('spoken report questions answered from saved records', () => {
  const day = (): ExecState => {
    let s = say(withBill(), '100 cash mila, baaki Ramesh ke khate mein', 'haan').state; // cash 100, udhaar 380
    s = say(s, 'tel 1 litre 140', 'UPI').state; // UPI 140
    s = say(s, 'Sunita ne 50 diye', 'haan').state; // repayment 50
    return s;
  };

  it('Hindi questions', () => {
    const s = day();
    expect(say(s, 'aaj UPI mein kitna aaya').last.message).toBe('Aaj UPI se 140 rupaye aaye, 1 bill.');
    expect(say(s, 'aaj kitna udhaar diya').last.message).toBe('Aaj naya udhaar 380 rupaye diya, 1 bill.');
    expect(say(s, 'aaj kitni vasooli hui').last.message).toBe('Aaj udhaar wapasi 50 rupaye, 1 entry.');
    expect(say(s, 'aaj galle mein kitna cash aaya').last.message).toContain('150 rupaye');
    expect(say(s, 'kul udhaar kitna hai').last.intent).toBe('REPORT_QUERY');
    expect(say(s, 'aaj kitna bika').last.message).toBe('Aaj 620 rupaye ki bikri, 2 bill. Cash 100, UPI 140, naya udhaar 380, udhaar wapasi 50 rupaye.');
  });

  it('English and Telugu questions', () => {
    const s = day();
    expect(say({ ...s, data: { ...s.data, settings: { ...s.data.settings, lang: 'en' } } }, 'how much UPI today').last.message).toBe('Today: 140 rupees received by UPI, 1 bills.');
    expect(say({ ...s, data: { ...s.data, settings: { ...s.data.settings, lang: 'en' } } }, 'what is the total outstanding').last.intent).toBe('REPORT_QUERY');
    const te = { ...s, data: { ...s.data, settings: { ...s.data.settings, lang: 'te' as const } } };
    expect(say(te, 'ఈరోజు UPI ఎంత వచ్చింది').last.message).toBe('ఈరోజు UPI లో 140 రూపాయలు వచ్చాయి, 1 బిల్లులు.');
    expect(say(te, 'ఈరోజు కొత్త అప్పు ఎంత').last.message).toContain('380');
  });

  it('says there is no record instead of inventing a number, and a repayment is never a sale', () => {
    const s = fresh('hi');
    expect(say(s, 'aaj UPI mein kitna aaya').last.message).toBe('Aaj koi UPI record nahi hai.');
    const d = day();
    expect(todaySummary(d.data, NOW).salesPaise).toBe(62_000);
    expect(periodSummary(d.data, 'week', NOW).salesPaise).toBeGreaterThan(62_000); // seed bills earlier this week
  });

  it('a customer question stays a customer question', () => {
    expect(say(fresh('hi'), 'Ramesh ka kitna udhaar hai').last.intent).toBe('CHECK_BALANCE');
    expect(say(fresh('hi'), 'Ramesh ne aaj 200 diye').last.intent).toBe('RECORD_PAYMENT');
  });
});

describe('fixing a saved bill', () => {
  it('"pichla bill cancel karo" asks, then reverses with a reason kept', () => {
    let s = say(withBill(), 'cash').state;
    const id = s.data.bills.at(-1)!.id;
    let r = say(s, 'pichla bill cancel karo');
    expect(r.last.intent).toBe('CANCEL_LAST_BILL');
    expect(r.state.ctx.pending?.kind).toBe('confirm_reverse');
    r = say(r.state, 'haan');
    s = r.state;
    const b = s.data.bills.find((x) => x.id === id)!;
    expect(b.voidedAt).toBeDefined();
    expect(b.voidReason).toBe('cancelled by voice');
    expect(say(s, 'cancel the last bill').state.ctx.pending?.kind).toBe('confirm_reverse'); // the bill before it
  });

  it('moves udhaar to the right customer without editing history', () => {
    const s = say(withBill(), 'Ramesh ke khate mein daal do', 'haan').state;
    const old = s.data.bills.at(-1)!;
    const r = moveBillToCustomer(s.data, old.id, 'cust_sunita', NOW);
    expect(balanceOf(r.data.ledger, 'cust_ramesh')).toBe(balanceOf(fresh().data.ledger, 'cust_ramesh'));
    expect(balanceOf(r.data.ledger, 'cust_sunita')).toBe(balanceOf(fresh().data.ledger, 'cust_sunita') + 48_000);
    expect(r.data.bills.find((b) => b.id === old.id)!.voidReason).toContain('wrong customer');
    expect(r.bill.correctionOf).toBe(old.id);
    expect(billParts(r.bill).creditPaise).toBe(48_000);
    expect(todaySummary(r.data, NOW).salesPaise).toBe(48_000); // counted once
  });
});

describe('customers with the same name', () => {
  const twoRameshes = () => {
    const s = withBill();
    const data = createCustomer(s.data, 'Ramesh Kumar', '9000012345', NOW, 'next street').data;
    return { ...s, data };
  };

  it('never picks one silently: asks, showing what tells them apart', () => {
    const r = say(twoRameshes(), 'Ramesh ke khate mein daal do');
    expect(r.state.ctx.pending?.kind).toBe('choose_customer');
    expect(r.last.message).toContain('Ramesh Kumar (next street, …2345)');
    expect(r.state.data.bills.length).toBe(withBill().data.bills.length);
  });

  it('answer by surname, note or position, then the usual confirmation', () => {
    for (const reply of ['Kumar wala', 'next street wala', 'doosra']) {
      const s = say(twoRameshes(), 'Ramesh ke khate mein daal do', reply).state;
      expect(s.ctx.pending?.kind).toBe('confirm_credit');
      const p = s.ctx.pending as { customerId: string };
      expect(s.data.customers.find((c) => c.id === p.customerId)!.name).toBe('Ramesh Kumar');
    }
    const first = say(twoRameshes(), 'Ramesh ka kitna baaki', 'pehla').last;
    expect(first.intent).toBe('CHECK_BALANCE');
    expect(first.message).toContain('Ramesh ka');
  });

  it('a full name is not ambiguous', () => {
    expect(say(twoRameshes(), 'Ramesh Kumar ke khate mein daal do').state.ctx.pending?.kind).toBe('confirm_credit');
  });
});

describe('every example shown on screen works (hi, en, te)', () => {
  it('split examples ask to confirm the split; query examples answer from records', async () => {
    const { EXAMPLES } = await import('../src/data/examples');
    for (const lang of ['hi', 'en', 'te'] as const) {
      const split = EXAMPLES[lang][2];
      const r = say(withBill(lang), split);
      expect(r.state.ctx.pending?.kind, `${lang}: ${split}`).toBe('confirm_split');
      const q = EXAMPLES[lang][4];
      expect(say(fresh(lang), q).last.intent, `${lang}: ${q}`).toBe('REPORT_QUERY');
    }
  });

  it('the demo walkthrough runs end to end through the real parser', async () => {
    const { DEMO_STEPS } = await import('../src/data/examples');
    const r = say(fresh('hi'), ...DEMO_STEPS.map((s) => s.text));
    const tones = r.results.map((x) => x.tone);
    expect(tones).not.toContain('error');
    const last = r.state.data.bills.at(-1)!;
    expect(last.split).toEqual({ cashPaise: 10_000, upiPaise: 0, creditPaise: 8_500 });
    expect(r.last.intent).toBe('REPORT_QUERY');
  });
});

describe('backup restore, metrics and PIN', () => {
  it('a JSON export restores to the same books', async () => {
    const { exportJson, parseBackup } = await import('../src/storage/persistence');
    const s = say(withBill(), '100 cash mila, baaki Ramesh ke khate mein', 'haan').state;
    const back = parseBackup(exportJson(s.data))!;
    expect(back.bills.at(-1)!.split).toEqual(s.data.bills.at(-1)!.split);
    expect(back.ledger).toEqual(s.data.ledger);
    expect(parseBackup('{"hello":1}')).toBeNull();
    expect(parseBackup('not json')).toBeNull();
  });

  it('metrics count voice bills, and a reversed bill is not correct', async () => {
    const { summarize } = await import('../src/state/metrics');
    const s = say(withBill(), 'cash').state;
    const bill = s.data.bills.at(-1)!;
    const events = [
      { at: NOW, intent: 'ADD_MULTIPLE_ITEMS' as const, source: 'voice' as const, tone: 'success' },
      { at: NOW, intent: 'SAVE_CASH_BILL' as const, source: 'voice' as const, tone: 'success', savedBillId: bill.id, billMs: 12_000, latencyMs: 800 },
      { at: NOW, intent: 'SAVE_CASH_BILL' as const, source: 'manual' as const, tone: 'success', savedBillId: 'other' },
      { at: NOW, intent: 'UNKNOWN' as const, source: 'voice' as const, tone: 'error' },
    ];
    let m = summarize(events, s.data, NOW);
    expect([m.correctVoiceTransactions, m.savedBills, m.voiceShare, m.medianBillSec, m.notUnderstoodRate]).toEqual([1, 2, 0.5, 12, 1 / 3]);
    m = summarize(events, reverseBill(s.data, bill.id, NOW), NOW);
    expect(m.correctVoiceTransactions).toBe(0);
  });

  it('PIN is stored as a hash and checked', async () => {
    const { hashPin, checkPin, isValidPin } = await import('../src/state/pin');
    const h = await hashPin('4321', 'shop_1');
    expect(h).not.toContain('4321');
    expect(await checkPin('4321', 'shop_1', h)).toBe(true);
    expect(await checkPin('1234', 'shop_1', h)).toBe(false);
    expect(isValidPin('12')).toBe(false);
  });
});
