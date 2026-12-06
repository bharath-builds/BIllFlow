import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createEmptyData } from '../src/data/seed';
import { balanceOf } from '../src/domain/ledger';
import { todaySummary } from '../src/domain/reports';
import { detectHeaderRow, suggestMapping } from '../src/import/fields';
import { applyImport, planImport } from '../src/import/plan';
import { parseCsv } from '../src/import/read';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { Lang } from '../src/types';

/**
 * The finale journey, end to end, in Hindi, English and Telugu: a new shop with
 * empty books imports a catalogue the assistant has never seen (a medical store,
 * English names only), then bills by voice with corrections, puts the bill on a
 * new customer's udhaar, takes a payment and reads the day's summary.
 */
const NOW = Date.UTC(2026, 11, 5, 6, 0);

interface Step {
  say: string;
  /** Bill lines after this step, as [product name, quantity]. */
  bill?: [string, number][];
  pending?: string | null;
}

const SCRIPTS: Record<'hi' | 'en' | 'te', { customer: string; steps: Step[] }> = {
  hi: {
    customer: 'Ravi',
    steps: [
      { say: 'do patta dolo aur ek crocin', bill: [['Dolo 650 Tablet', 2], ['Crocin Advance Tablet', 1]] },
      { say: 'crocin nahi combiflam', bill: [['Dolo 650 Tablet', 2], ['Combiflam Tablet', 1]] },
      { say: 'ek vicks' },
      { say: 'saridon nahi, moov' },
      { say: 'ek aur' },
      { say: 'vicks hata do' },
      { say: 'teen electral', bill: [['Dolo 650 Tablet', 2], ['Combiflam Tablet', 1], ['Moov Cream', 2], ['Electral ORS Powder', 3]] },
      { say: 'Ravi ke khate mein daal do', pending: 'create_customer' },
      { say: 'haan', pending: 'confirm_credit' },
      { say: 'haan', pending: null, bill: [] },
      { say: 'Ravi ka kitna baaki hai' },
      { say: 'Ravi ne 100 diye', pending: 'confirm_payment' },
      { say: 'haan', pending: null },
      { say: 'aaj kitna bika' },
    ],
  },
  en: {
    customer: 'Ravi',
    steps: [
      { say: 'two dolo and one crocin', bill: [['Dolo 650 Tablet', 2], ['Crocin Advance Tablet', 1]] },
      { say: 'not crocin, combiflam', bill: [['Dolo 650 Tablet', 2], ['Combiflam Tablet', 1]] },
      { say: 'one vicks' },
      { say: 'not saridon, moov' },
      { say: 'one more' },
      { say: 'remove the vicks' },
      { say: 'three electral', bill: [['Dolo 650 Tablet', 2], ['Combiflam Tablet', 1], ['Moov Cream', 2], ['Electral ORS Powder', 3]] },
      { say: "put it on Ravi's account", pending: 'create_customer' },
      { say: 'yes', pending: 'confirm_credit' },
      { say: 'yes', pending: null, bill: [] },
      { say: 'how much does Ravi owe' },
      { say: 'Ravi paid 100', pending: 'confirm_payment' },
      { say: 'yes', pending: null },
      { say: 'today sales' },
    ],
  },
  te: {
    customer: 'రవి',
    steps: [
      { say: 'రెండు dolo ఒక crocin', bill: [['Dolo 650 Tablet', 2], ['Crocin Advance Tablet', 1]] },
      { say: 'crocin కాదు combiflam', bill: [['Dolo 650 Tablet', 2], ['Combiflam Tablet', 1]] },
      { say: 'ఒక vicks' },
      { say: 'saridon కాదు moov' },
      { say: 'ఇంకోటి' },
      { say: 'vicks తీసేయండి' },
      { say: 'మూడు electral', bill: [['Dolo 650 Tablet', 2], ['Combiflam Tablet', 1], ['Moov Cream', 2], ['Electral ORS Powder', 3]] },
      { say: 'రవి ఖాతాలో వేయండి', pending: 'create_customer' },
      { say: 'అవును', pending: 'confirm_credit' },
      { say: 'అవును', pending: null, bill: [] },
      { say: 'రవి బాకీ ఎంత' },
      { say: 'రవి 100 కట్టారు', pending: 'confirm_payment' },
      { say: 'అవును', pending: null },
      { say: 'ఈరోజు ఎంత' },
    ],
  },
};

async function newMedicalShop(lang: Lang) {
  const data = createEmptyData(NOW - 60_000, { shopName: 'Shree Medicals', lang, speak: false, onboarded: true, demoMode: false });
  const rows = parseCsv(readFileSync('public/demo/medical-store.csv', 'utf8'));
  const header = detectHeaderRow(rows);
  const plan = planImport(data, rows, header, suggestMapping(rows[header]), 'skip');
  expect(plan.counts).toEqual({ create: 30, update: 0, skip: 0, error: 0, empty: 0 });
  return (await applyImport(data, plan, 'medical-store.csv', NOW - 30_000)).data;
}

describe('finale journey: new shop → unseen catalogue → voice billing → udhaar → payment', () => {
  for (const lang of ['hi', 'en', 'te'] as const) {
    it(lang, async () => {
      const { customer, steps } = SCRIPTS[lang];
      let st: ExecState = { data: await newMedicalShop(lang), ctx: emptyContext() };
      expect(st.data.customers).toEqual([]);
      for (const step of steps) {
        const o = runText(st, step.say, { now: NOW });
        st = { data: o.data, ctx: o.ctx };
        const where = `${lang}: "${step.say}" → ${o.result.message}`;
        expect(o.result.tone, where).not.toBe('error');
        if (step.bill) expect(st.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]), where).toEqual(step.bill);
        if (step.pending !== undefined) expect(st.ctx.pending?.kind ?? null, where).toBe(step.pending);
      }
      // One new customer, named exactly as said; ₹466 on credit, ₹100 paid back.
      expect(st.data.customers.map((c) => c.name)).toEqual([customer]);
      const id = st.data.customers[0].id;
      expect(balanceOf(st.data.ledger, id)).toBe(36_600);
      expect(st.data.bills).toHaveLength(1);
      expect(st.data.bills[0]).toMatchObject({ method: 'credit', totalPaise: 46_600, customerId: id });
      const today = todaySummary(st.data, NOW);
      expect([today.salesPaise, today.creditSalesPaise, today.repaymentsPaise, today.billCount]).toEqual([46_600, 46_600, 10_000, 1]);
    });
  }
});

describe('finale journey: the shop teaches its own words', () => {
  it('"ek balm" asks once; after "doosra, hamesha" any quantity of balm is Zandu, in this shop only', async () => {
    let st: ExecState = { data: await newMedicalShop('hi'), ctx: emptyContext() };
    const turn = (say: string) => {
      const o = runText(st, say, { now: NOW });
      st = { data: o.data, ctx: o.ctx };
      return o;
    };
    expect(turn('ek balm').ctx.pending?.kind).toBe('choose_product');
    expect(turn('doosra, hamesha').result.message).toMatch(/yaad rakhunga/);
    expect(st.data.learned.map((l) => l.phrase)).toEqual(['balm']);
    turn('balm hata do');
    const again = turn('do balm');
    expect(again.ctx.pending).toBeNull();
    expect(st.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000])).toEqual([['Zandu Balm', 2]]);
    // Another shop with the same catalogue has learned nothing.
    const other = runText({ data: await newMedicalShop('hi'), ctx: emptyContext() }, 'do balm', { now: NOW });
    expect(other.ctx.pending?.kind).toBe('choose_product');
  });
});
