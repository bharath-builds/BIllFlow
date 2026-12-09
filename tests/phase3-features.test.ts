import { describe, expect, it } from 'vitest';
import { assist, toCommand, validateProposal } from '../src/assistant/assist';
import type { LlmProvider } from '../src/assistant/llm';
import { fromRows, toRows } from '../src/cloud/mapping';
import { addItem, setDiscount, totalsOf } from '../src/domain/billing';
import { createProduct } from '../src/domain/catalog';
import { balanceOf, commitCashBill, commitCreditBill, loadBillForEdit } from '../src/domain/ledger';
import { receiptText } from '../src/domain/receipt';
import { emptyContext } from '../src/state/executor';
import { resolveTheme, setThemePreference } from '../src/state/theme';
import { toSpokenText } from '../src/voice/spoken';
import { fresh, NOW } from './helpers';

function fakeLlm(reply: unknown): LlmProvider {
  return {
    name: 'fake',
    health: async () => true,
    completeJson: async () => reply,
  };
}

describe('Phase 3: tax, discounts & receipt', () => {
  it('computes item-level GST only when taxEnabled is true and includes it on receipts', () => {
    const base = fresh('en').data;
    const prod = createProduct(base, { name: 'Olive Oil', unit: 'l', ratePaise: 50_000, taxRateBp: 1200, aliases: [] }, NOW);
    const offDraft = addItem(prod.data.draft, {
      productId: prod.product.id,
      name: prod.product.name,
      qtyMilli: 1000,
      unit: 'l',
      ratePaise: 50_000,
      taxRateBp: 1200,
    }).draft;

    expect(totalsOf(offDraft, false).taxPaise ?? 0).toBe(0);
    expect(totalsOf(offDraft, false).totalPaise).toBe(50_000);
    expect(totalsOf(offDraft, true).taxPaise).toBe(6_000);
    expect(totalsOf(offDraft, true).totalPaise).toBe(56_000);

    const discounted = setDiscount(offDraft, 10_000);
    expect(totalsOf(discounted, true).taxPaise).toBe(4_800);
    expect(totalsOf(discounted, true).totalPaise).toBe(44_800);

    const committed = commitCashBill(
      { ...prod.data, settings: { ...prod.data.settings, taxEnabled: true }, draft: discounted },
      NOW,
      'upi',
    );
    expect(committed.bill.taxPaise).toBe(4_800);
    expect(committed.bill.totalPaise).toBe(44_800);
    expect(receiptText(committed.data, committed.bill.id)).toContain('Tax +₹48');

    const roundTrip = fromRows(toRows(committed.data, 'shop-1'), committed.data.settings, NOW);
    expect(roundTrip.bills.find((b) => b.id === committed.bill.id)?.taxPaise).toBe(4_800);
  });
});

describe('Phase 3: Edit & Reissue saved bills', () => {
  it('voids the original bill, reverses udhaar, and links replacement via correctionOf', () => {
    const base = fresh('en').data;
    const prod = base.products[0];
    const cust = base.customers[0];
    const beforeBal = balanceOf(base.ledger, cust.id);
    const d1 = addItem(base.draft, { productId: prod.id, name: prod.name, qtyMilli: 2000, unit: prod.unit, ratePaise: 10_000 }).draft;
    const saved1 = commitCreditBill({ ...base, draft: d1 }, cust.id, NOW);
    expect(balanceOf(saved1.data.ledger, cust.id)).toBe(beforeBal + 20_000);

    const loaded = loadBillForEdit(saved1.data, saved1.bill.id, NOW + 1000);
    expect(loaded.draft.editingBillId).toBe(saved1.bill.id);
    const d2 = addItem(loaded.draft, { productId: prod.id, name: prod.name, qtyMilli: 1000, unit: prod.unit, ratePaise: 5_000 }).draft;
    const saved2 = commitCreditBill({ ...loaded, draft: d2 }, cust.id, NOW + 2000);

    const oldBill = saved2.data.bills.find((b) => b.id === saved1.bill.id)!;
    expect(oldBill.voidedAt).toBe(NOW + 2000);
    expect(oldBill.voidReason).toBe('edited');
    expect(saved2.bill.correctionOf).toBe(saved1.bill.id);
    expect(balanceOf(saved2.data.ledger, cust.id)).toBe(beforeBal + 25_000);
  });
});

describe('Phase 3: expanded grounded AI assistant & spoken diaspora currency', () => {
  it('executes grounded update_qty, apply_discount, and report_query LLM proposals', async () => {
    const s = fresh('en');
    const prod = s.data.products[0];
    const d = addItem(s.data.draft, { productId: prod.id, name: prod.name, qtyMilli: 1000, unit: prod.unit, ratePaise: 10_000 }).draft;
    const state = { data: { ...s.data, draft: d }, ctx: emptyContext() };

    const g = { productIds: new Set([prod.id]), customerIds: new Set<string>(), numbers: [10, 3] };
    expect(validateProposal({ action: 'apply_discount', amount: null, percent: 10 }, g).ok).toBe(true);
    expect(validateProposal({ action: 'apply_discount', amount: null, percent: 25 }, g)).toEqual({ ok: false, reason: 'invented_number' });
    expect(validateProposal({ action: 'update_qty', productId: prod.id, qty: 3, unit: null }, g).ok).toBe(true);
    expect(validateProposal({ action: 'update_qty', productId: 'unknown_id', qty: 3, unit: null }, g)).toEqual({ ok: false, reason: 'unknown_product' });
    expect(validateProposal({ action: 'remove_item', productId: prod.id }, g).ok).toBe(true);

    const cmd = toCommand({ action: 'apply_discount', amount: null, percent: 10 }, '10', [{ id: prod.id, name: prod.name, pricePaise: 10_000, unit: prod.unit, stockMilli: null }], [], 'text');
    expect(cmd?.intent).toBe('APPLY_DISCOUNT');
    expect(cmd?.percent).toBe(10);

    const resReport = await assist(state, 'how did business look', {
      llm: fakeLlm({ action: 'report_query', metric: 'sales', period: 'today' }),
      now: NOW,
    });
    expect(resReport.via).toBe('llm');
    expect(resReport.result.intent).toBe('REPORT_QUERY');

    const badDiscount = await assist(state, 'how did business look', {
      llm: fakeLlm({ action: 'apply_discount', amount: null, percent: 25 }),
      now: NOW,
    });
    expect(badDiscount.rejected).toBe('invented_number');
  });

  it('expands diaspora currency amounts for speech output', () => {
    expect(toSpokenText('Total $12.50', 'en')).toContain('twelve dollars fifty cents');
    expect(toSpokenText('Total £9', 'en')).toContain('nine pounds');
    expect(toSpokenText('Total AED 45', 'en')).toContain('forty five dirhams');
  });

  it('resolves theme preferences cleanly', () => {
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
    setThemePreference('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    setThemePreference('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
