import { describe, expect, it } from 'vitest';
import { balanceOf } from '../src/domain/ledger';
import { todaySummary } from '../src/domain/reports';
import { fresh, NOW, payable, say } from './helpers';

describe('primary acceptance journey (Hindi)', () => {
  it('produces the exact amounts from the brief', () => {
    let s = fresh('hi');

    let r = say(s, 'Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140.');
    s = r.state;
    expect(s.data.draft.items).toHaveLength(4);
    expect(payable(s)).toBe(66_500);
    expect(r.last.message).toBe('Chaar items added. Total 665 rupaye.');
    const daal = s.data.draft.items[0];
    expect([daal.qtyMilli, daal.unit, daal.ratePaise, daal.totalPaise]).toEqual([2000, 'kg', 9000, 18000]);
    const chawal = s.data.draft.items[1];
    expect([chawal.ratePaise, chawal.totalPaise]).toEqual([6000, 30000]);
    const tel = s.data.draft.items[3];
    expect([tel.qtyMilli, tel.unit, tel.ratePaise]).toEqual([1000, 'l', 14000]);

    r = say(s, 'Cheeni hata do.');
    s = r.state;
    expect(payable(s)).toBe(62_000);
    expect(r.last.message).toContain('620');

    r = say(s, 'Chawal 6 kilo kar do.');
    s = r.state;
    expect(payable(s)).toBe(68_000);
    expect(s.data.draft.items.find((i) => i.productId === 'p_chawal')!.ratePaise).toBe(6000);

    r = say(s, 'Das rupaye kam karo.');
    s = r.state;
    expect(payable(s)).toBe(67_000);
    expect(r.last.message).toContain('670');

    r = say(s, 'Ramesh ke khate mein daal do.');
    s = r.state;
    expect(s.ctx.pending?.kind).toBe('confirm_credit');
    expect(r.last.message).toContain('250');
    expect(r.last.message).toContain('670');
    expect(r.last.message).toContain('920');
    expect(s.data.bills.filter((b) => b.method === 'credit')).toHaveLength(0); // nothing saved before confirmation

    r = say(s, 'Haan');
    s = r.state;
    expect(r.last.message).toBe('Ramesh ke khate mein 670 rupaye jode. Total baaki 920 rupaye.');
    expect(balanceOf(s.data.ledger, 'cust_ramesh')).toBe(92_000);
    expect(s.data.draft.items).toHaveLength(0);

    // Repeating the command must not create a duplicate bill.
    r = say(s, 'Ramesh ke khate mein daal do.', 'haan');
    s = r.state;
    expect(s.data.bills.filter((b) => b.method === 'credit')).toHaveLength(1);

    r = say(s, 'Ramesh ka kitna baaki hai?');
    s = r.state;
    expect(r.last.message).toBe('Ramesh ka 920 rupaye baaki hai.');

    r = say(s, 'Ramesh ne 200 diye.');
    s = r.state;
    expect(s.ctx.pending?.kind).toBe('confirm_payment');
    r = say(s, 'haan');
    s = r.state;
    expect(r.last.message).toBe('200 rupaye received. Ramesh ka 720 rupaye baaki hai.');
    expect(balanceOf(s.data.ledger, 'cust_ramesh')).toBe(72_000);

    const today = todaySummary(s.data, NOW);
    expect(today.salesPaise).toBe(67_000);
    expect(today.creditSalesPaise).toBe(67_000);
    expect(today.repaymentsPaise).toBe(20_000);
    expect(today.cashReceivedPaise).toBe(20_000);
    expect(today.billCount).toBe(1);
    expect(today.outstandingPaise).toBe(72_000 + 12_000);

    r = say(s, 'Ramesh ko yaad dilao');
    expect(r.last.reminder?.message).toContain('Namaste Ramesh ji, aapke khate mein ₹720 baaki hain.');

    r = say(s, 'Aaj kitna bika?');
    expect(r.last.message).toBe('Aaj 670 rupaye ki bikri, 1 bill. Cash 0, UPI 0, naya udhaar 670, udhaar wapasi 200 rupaye.');
  });
});
