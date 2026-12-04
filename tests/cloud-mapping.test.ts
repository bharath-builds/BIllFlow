import { describe, expect, it } from 'vitest';
import { fromRows, toRows } from '../src/cloud/mapping';
import { createSeedData } from '../src/data/seed';
import { allBalances } from '../src/domain/ledger';
import { todaySummary } from '../src/domain/reports';
import { runText } from '../src/state/executor';
import { emptyContext } from '../src/state/executor';

const NOW = Date.UTC(2026, 10, 20, 6, 0, 0);

function sampleData() {
  let state = { data: createSeedData(NOW), ctx: emptyContext() };
  for (const cmd of ['Daal 2 kilo 180, chawal 5 kilo 300', 'Ramesh ke khate mein daal do', 'haan', 'Ramesh ne 200 diye', 'haan', 'cheeni 1 kilo 45', 'cash']) {
    const out = runText(state, cmd, { now: NOW });
    state = { data: out.data, ctx: out.ctx };
  }
  return state.data;
}

describe('cloud mapping', () => {
  it('round-trips books without changing balances or totals', () => {
    const data = sampleData();
    const back = fromRows(toRows(data, 'shop-1'), data.settings, NOW);
    expect(back.bills).toEqual(data.bills);
    expect(back.payments).toEqual(data.payments);
    expect(back.customers).toEqual(data.customers);
    expect(back.products).toEqual(data.products);
    expect([...back.ledger].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...data.ledger].sort((a, b) => a.id.localeCompare(b.id)));
    expect(allBalances(back)).toEqual(allBalances(data));
    expect(todaySummary(back, NOW)).toEqual(todaySummary(data, NOW));
    expect(back.billCounter).toBe(data.billCounter);
  });

  it('numbers bill lines in order and scopes every row to the shop', () => {
    const rows = toRows(sampleData(), 'shop-1');
    const lines = rows.bill_items.filter((r) => r.bill_id === rows.bills[rows.bills.length - 2].id);
    expect(lines.map((l) => l.line_no)).toEqual(lines.map((_, i) => i + 1));
    for (const table of Object.values(rows)) for (const r of table) expect(r.shop_id).toBe('shop-1');
  });
});
