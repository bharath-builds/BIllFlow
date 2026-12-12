import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { balanceOf } from '../src/domain/ledger';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { Lang } from '../src/types';
import { NOW } from './helpers';

/** Round 1 readiness, phase 4: every core workflow completed by voice alone, from a fresh sample shop. */
type Biz = 'grocery' | 'medical' | 'clothing' | 'other';
function run(business: Biz, lang: Lang, lines: string[]) {
  const d = createSeedData(NOW, business);
  let s: ExecState = { data: { ...d, settings: { ...d.settings, lang } }, ctx: emptyContext() };
  const start = s.data;
  const replies: string[] = [];
  for (const t of lines) {
    const o = runText(s, t, { now: NOW });
    s = { data: o.data, ctx: o.ctx };
    replies.push(o.result.message);
  }
  const saved = s.data.bills.slice(start.bills.length);
  const bal = (name: string) => balanceOf(s.data.ledger, s.data.customers.find((c) => c.name === name)!.id) / 100;
  return { s, saved, replies, bal, lines: s.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]) };
}

describe('voice-only workflows', () => {
  it('1 grocery billing: several items in one sentence, total, finish, haan', () => {
    const r = run('grocery', 'hi', ['do kilo chawal, ek kilo cheeni aur aadha litre tel', 'teen maggi', 'kitna hua', 'bas', 'haan']);
    expect(r.saved).toHaveLength(1);
    expect(r.saved[0]).toMatchObject({ method: 'cash', totalPaise: 27_700 });
  });
  it('2 corrections: "nahi 2 kilo", remove by name', () => {
    const r = run('grocery', 'hi', ['atta 3 kilo', 'nahi 2 kilo', 'maggi 2', 'maggi hata do', 'cheeni 1 kilo']);
    expect(r.lines).toEqual([['Atta', 2], ['Cheeni', 1]]);
  });
  it('3 cash with change, UPI, and split cash + UPI', () => {
    const cash = run('grocery', 'hi', ['daal 2 kilo', '500 ka note diya', 'haan']);
    expect(cash.replies[1]).toContain('320');
    expect(cash.saved[0]).toMatchObject({ method: 'cash', totalPaise: 18_000 });
    expect(run('grocery', 'en', ['2 kg rice and 1 kg sugar', 'paid by phonepe']).saved[0]).toMatchObject({ method: 'upi', totalPaise: 16_500 });
    const split = run('grocery', 'hi', ['daal 2 kilo', 'chawal 2 kilo', '100 cash baaki UPI']);
    expect(split.saved[0].totalPaise).toBe(30_000);
    expect(split.saved[0].split).toBeTruthy();
  });
  it('4 credit for an existing and a new customer, and a repayment in Telugu', () => {
    const old = run('grocery', 'hi', ['cheeni 1 kilo', 'Sunita ke khate mein', 'haan']);
    expect(old.bal('Sunita')).toBe(165);
    const neu = run('grocery', 'hi', ['cheeni 1 kilo', 'Kavita ke khate mein likh do', 'haan', 'haan']);
    expect(neu.bal('Kavita')).toBe(45);
    const paid = run('grocery', 'te', ['రమేష్ 100 ఇచ్చాడు', 'అవును']);
    expect(paid.bal('Ramesh')).toBe(150);
  });
  it('5 business reports change nothing', () => {
    const r = run('grocery', 'hi', ['aaj ki bikri kitni', 'aaj UPI mein kitna aaya', 'kul baaki kitna hai', 'sabse zyada udhaar kiska', 'sabse zyada kya bikta hai']);
    expect(r.saved).toHaveLength(0);
    expect(r.replies[2]).toContain('370');
    expect(r.replies[3]).toContain('Ramesh 250');
  });
  it('7 medical, clothing and stationery catalogues', () => {
    expect(run('medical', 'hi', ['do patta dolo', 'ek vicks aur ek ORS', 'cash']).saved[0].totalPaise).toBe(17_700);
    const cloth = run('clothing', 'hi', ['ek shirt XL size', 'do jeans 32 number', 'teen meter cotton kapda', 'UPI']);
    expect(cloth.saved[0]).toMatchObject({ method: 'upi', totalPaise: 261_000 });
    expect(run('other', 'en', ['five pens and two notebooks', 'one A4 paper packet', 'remove the pens', 'cash']).saved[0].totalPaise).toBe(36_000);
  });
  it('cancel the last bill by voice keeps an auditable record', () => {
    const r = run('grocery', 'hi', ['cheeni 1 kilo', 'cash', 'pichla bill cancel karo', 'haan']);
    expect(r.saved[0].voidedAt).toBeTruthy();
  });
});
