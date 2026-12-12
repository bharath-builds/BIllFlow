import { describe, expect, it } from 'vitest';
import { balanceOf } from '../src/domain/ledger';
import { executeCommand, runText, structured } from '../src/state/executor';
import { fresh, NOW, payable, say } from './helpers';

describe('product memory', () => {
  it('uses the remembered rate when only quantity is spoken', () => {
    const r = say(fresh(), 'Daal 2 kilo');
    expect(r.last.message).toBe('Daal 2 kilo, 180 rupaye.');
    expect(payable(r.state)).toBe(18000);
  });
  it('asks for a rate when none is known, and completes with the answer', () => {
    let s = fresh();
    s = { ...s, data: { ...s.data, products: s.data.products.map((p) => (p.id === 'p_daal' ? { ...p, ratePaise: null } : p)) } };
    let r = say(s, 'Daal 2 kilo');
    expect(r.last.message).toBe('Daal ka rate kya hai?');
    expect(r.state.ctx.pending?.kind).toBe('need_rate');
    r = say(r.state, '90 rupaye kilo');
    expect(payable(r.state)).toBe(18000);
    expect(r.state.ctx.pending).toBeNull();
  });
  it('a line total never changes the catalogue rate; a rate said on purpose does, and is said out loud', () => {
    // B1: "Daal 2 kilo 200" bills ₹200 but the shop's daal rate stays ₹90.
    let r = say(fresh(), 'Daal 2 kilo 200');
    expect(r.state.data.products.find((p) => p.id === 'p_daal')!.ratePaise).toBe(9000);
    r = say(r.state, 'cash');
    expect(r.state.data.products.find((p) => p.id === 'p_daal')!.ratePaise).toBe(9000);
    // A rate said as a rate is remembered only after a successful save, and announced.
    r = say(fresh(), 'Daal 2 kilo 100 rupaye kilo');
    expect(r.state.data.products.find((p) => p.id === 'p_daal')!.ratePaise).toBe(9000);
    r = say(r.state, 'cash');
    expect(r.state.data.products.find((p) => p.id === 'p_daal')!.ratePaise).toBe(10000);
    expect(r.last.message).toMatch(/Naya rate yaad rakha/);
  });
  it('adds unknown products with a price and learns them on save', () => {
    const r = say(fresh(), 'kurkure 2 packet 30', 'cash');
    expect(r.state.data.products.some((p) => p.name === 'Kurkure' && p.ratePaise === 1500)).toBe(true);
  });
});

describe('ambiguity and clarification', () => {
  it('asks whether a price equal to the remembered rate is per unit or total', () => {
    let r = say(fresh(), 'daal 2 kilo 90');
    expect(r.state.ctx.pending?.kind).toBe('price_kind');
    expect(r.state.data.draft.items).toHaveLength(0);
    r = say(r.state, 'per kilo');
    expect(payable(r.state)).toBe(18000);
  });
  it('does not ask "heard right?" for a clear product name at the modest confidence browsers report', () => {
    const out = runText(fresh(), 'daal 2 kilo 180', { confidence: 0.45, now: NOW });
    expect(out.data.draft.items[0].uncertain).toBeUndefined();
    expect(out.ctx.pending).toBeNull();
  });
  it('flags very-low-confidence recognition and lets the user confirm', () => {
    const out = runText(fresh(), 'daal 2 kilo 180', { confidence: 0.2, now: NOW });
    expect(out.data.draft.items[0].uncertain).toBe(true);
    expect(out.ctx.pending?.kind).toBe('confirm_uncertain');
    // Saving is blocked until the doubtful line is confirmed.
    const blocked = runText({ data: out.data, ctx: out.ctx }, 'cash', { now: NOW });
    expect(blocked.data.bills.length).toBe(out.data.bills.length);
    const ok = runText({ data: blocked.data, ctx: blocked.ctx }, 'haan', { now: NOW });
    expect(ok.data.draft.items[0].uncertain).toBeUndefined();
  });
  it('rejecting an uncertain item removes it', () => {
    const out = runText(fresh(), 'daal 2 kilo 180', { confidence: 0.2, now: NOW });
    const no = runText({ data: out.data, ctx: out.ctx }, 'nahi', { now: NOW });
    expect(no.data.draft.items).toHaveLength(0);
  });
});

describe('safety', () => {
  it('never changes records for unknown commands', () => {
    const s = fresh();
    const r = say(s, 'mausam kaisa hai');
    expect(r.last.intent).toBe('UNSUPPORTED');
    expect(r.state.data).toBe(s.data);
  });
  it('rejects a discount larger than the bill', () => {
    const r = say(fresh(), 'daal 2 kilo 180', '500 rupaye kam karo');
    expect(r.last.tone).toBe('error');
    expect(payable(r.state)).toBe(18000);
  });
  it('will not save empty bills', () => {
    const r = say(fresh(), 'cash');
    expect(r.last.message).toBe('Bill khaali hai. Pehle saamaan boliye.');
  });
  it('handles overpayment explicitly by capping at the balance after confirmation', () => {
    let r = say(fresh(), 'Ramesh ne 500 diye');
    expect(r.last.tone).toBe('warning');
    expect(r.last.message).toContain('250');
    r = say(r.state, 'haan');
    expect(balanceOf(r.state.data.ledger, 'cust_ramesh')).toBe(0);
  });
  it('warns about a repeated payment of the same amount', () => {
    let r = say(fresh(), 'Ramesh ne 100 diye', 'haan', 'Ramesh ne 100 diye');
    expect(r.state.ctx.pending).toMatchObject({ kind: 'confirm_payment', duplicate: true });
    r = say(r.state, 'nahi');
    expect(balanceOf(r.state.data.ledger, 'cust_ramesh')).toBe(15000);
  });
  it('confirming twice does not double-record', () => {
    const r = say(fresh(), 'Ramesh ne 100 diye', 'haan', 'haan');
    expect(r.state.data.payments).toHaveLength(1);
    expect(r.last.message).toBe('Confirm karne ko kuch nahi hai.');
  });
});

describe('customers', () => {
  it('asks before creating an unknown customer, then continues to the credit confirmation', () => {
    let r = say(fresh(), 'daal 2 kilo 180', 'Suresh ke khate mein daal do');
    expect(r.state.ctx.pending?.kind).toBe('create_customer');
    expect(r.state.data.customers).toHaveLength(3);
    r = say(r.state, 'haan');
    expect(r.state.data.customers).toHaveLength(4);
    expect(r.state.ctx.pending?.kind).toBe('confirm_credit');
    r = say(r.state, 'haan');
    const suresh = r.state.data.customers.find((c) => c.name === 'Suresh')!;
    expect(balanceOf(r.state.data.ledger, suresh.id)).toBe(18000);
  });
  it('generates a localised reminder', () => {
    const s = fresh('te');
    const r = say(s, 'రమేష్ గుర్తు చేయి');
    expect(r.last.reminder?.message).toContain('₹250');
    expect(r.last.reminder?.message).toContain('నమస్తే');
  });
});

describe('undo', () => {
  it('undoes draft changes step by step', () => {
    const r = say(fresh(), 'daal 2 kilo 180', 'chawal 5 kilo 300', 'undo');
    expect(payable(r.state)).toBe(18000);
  });
  it('reverses a committed bill only after confirmation', () => {
    let r = say(fresh(), 'daal 2 kilo 180', 'cash', 'undo');
    expect(r.state.ctx.pending?.kind).toBe('confirm_reverse');
    r = say(r.state, 'haan');
    expect(r.state.data.bills.at(-1)!.voidedAt).toBeDefined();
  });
});

describe('manual and voice share one state', () => {
  it('structured manual commands go through the same executor', () => {
    const s = say(fresh(), 'daal 2 kilo 180').state;
    const out = executeCommand(s, structured('APPLY_DISCOUNT', { amountPaise: 1000 }), NOW);
    expect(payable(out)).toBe(17000);
    const credit = executeCommand(out, structured('SAVE_CREDIT_BILL', { customer: { name: 'Sunita', customerId: 'cust_sunita', score: 1 } }), NOW);
    expect(credit.ctx.pending?.kind).toBe('confirm_credit');
  });
});

describe('English responses', () => {
  it('speaks English when the shop language is English', () => {
    const r = say(fresh('en'), 'rice 5 kg 300 and sugar 1 kg 45');
    expect(r.last.message).toBe('Two items added. Total 345 rupees.');
  });
});

describe('confirmations are bound to the exact bill', () => {
  it('a yes given for one bill does not commit an edited bill; it asks again with the new total', async () => {
    const { updateQty } = await import('../src/domain/billing');
    const { withDraft } = await import('../src/state/executor');
    let r = say(fresh(), 'daal 2 kilo 180', 'Ramesh ke khate mein daal do');
    expect(r.state.ctx.pending?.kind).toBe('confirm_credit');
    const billsBefore = r.state.data.bills.length;
    // A tap on the bill screen changes the quantity while the question is open.
    const item = r.state.data.draft.items[0];
    const edited = { ...r.state, data: withDraft(r.state.data, updateQty(r.state.data.draft, item.id, 3000)) };
    r = say(edited, 'haan');
    expect(r.state.data.bills.length).toBe(billsBefore);
    expect(r.last.tone).toBe('question');
    expect(r.last.message).toMatch(/badal gaya/);
    expect(r.state.ctx.pending?.kind).toBe('confirm_credit');
    // The new question can be confirmed, for the bill as it now is.
    r = say(r.state, 'haan');
    expect(r.state.data.bills.length).toBe(billsBefore + 1);
    expect(r.state.data.bills.at(-1)!.totalPaise).toBe(27000);
  });
});

describe('typed commands found broken in the app (2026-12-05)', () => {
  it('removes an item that was added by name and is not in the catalogue', () => {
    const r = say(fresh(), 'maggi 2 packet 30', 'remove maggi');
    expect(r.last.message).toBe('Maggi hata diya. Total 0 rupaye.');
    expect(r.state.data.draft.items).toHaveLength(0);
  });
  it('still says what is missing when the item is not on the bill', () => {
    const r = say(fresh(), 'daal 2 kilo 180', 'remove maggi');
    expect(r.state.data.draft.items).toHaveLength(1);
    expect(r.last.tone).toBe('warning');
  });
  it.each(['total', 'total kitna hua', 'what is the total', 'bill total'])('"%s" says the bill total', (q) => {
    const r = say(fresh(), 'daal 2 kilo 180', q);
    expect(r.last.message).toBe('Total 180 rupaye.');
    expect(r.state.data.draft.items).toHaveLength(1);
  });
  it('asking for the total does not cancel the question the app is waiting on', () => {
    let s = fresh();
    s = { ...s, data: { ...s.data, products: s.data.products.map((p) => (p.id === 'p_daal' ? { ...p, ratePaise: null } : p)) } };
    const r = say(s, 'Daal 2 kilo', 'total');
    expect(r.state.ctx.pending?.kind).toBe('need_rate');
  });
  it('a price with the total word is still a price, not a total question', () => {
    const r = say(fresh(), 'daal 2 kilo 200 total');
    expect(payable(r.state)).toBe(20000);
  });
});
