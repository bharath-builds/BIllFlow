import { describe, expect, it } from 'vitest';
import { createEmptyData } from '../src/data/seed';
import { learn } from '../src/domain/learning';
import { emptyContext, runText } from '../src/state/executor';
import type { AppData, Product } from '../src/types';

/** A large made-up catalogue: 5,000 products with two-word names. */
function bigShop(n: number): AppData {
  const data = createEmptyData(1_000, { shopName: 'Big', lang: 'hi', speak: false, onboarded: true, demoMode: false });
  const a = ['Sona', 'Basmati', 'Toor', 'Moong', 'Tata', 'Amul', 'Fortune', 'Aashirvaad', 'Surf', 'Parle', 'Britannia', 'Haldiram', 'Everest', 'MDH', 'Dabur', 'Colgate', 'Lux', 'Dettol', 'Nestle', 'Patanjali'];
  const b = ['Rice', 'Dal', 'Salt', 'Tea', 'Ghee', 'Oil', 'Atta', 'Soap', 'Biscuit', 'Namkeen', 'Masala', 'Honey', 'Paste', 'Shampoo', 'Coffee'];
  const products: Product[] = [];
  for (let i = 0; i < n; i++) {
    products.push({
      id: `p${i}`, code: `P${i}`, name: `${a[i % a.length]} ${b[Math.floor(i / a.length) % b.length]} ${i}`, names: {}, aliases: [],
      unit: 'kg', ratePaise: 1_000 + i, costPaise: null, mrpPaise: null, trackStock: false, active: true, createdAt: 1_000, updatedAt: 1_000,
    } as unknown as Product);
  }
  return { ...data, products };
}

describe('performance (5,000 products)', () => {
  it('matches a spoken item quickly once the index is built', () => {
    let data = bigShop(5_000);
    data = learn(data, { kind: 'product_name', phrase: 'lambu', targetId: 'p42' }, 1_500).data;
    const t0 = performance.now();
    runText({ data, ctx: emptyContext() }, 'lambu 2 kilo', { now: 2_000 });
    const first = performance.now() - t0;
    const lines = ['lambu 2 kilo', 'tata salt 1 kilo', 'dabur honey 3 kilo', 'kuch nahi 2 kilo'];
    const t1 = performance.now();
    const runs = 40;
    for (let i = 0; i < runs; i++) runText({ data, ctx: emptyContext() }, lines[i % lines.length], { now: 2_000 });
    const each = (performance.now() - t1) / runs;
    console.log(`5,000 products: first utterance (builds the index) ${first.toFixed(0)} ms, then ${each.toFixed(1)} ms per utterance`);
    expect(runText({ data, ctx: emptyContext() }, 'lambu 2 kilo', { now: 2_000 }).data.draft.items[0]?.productId).toBe('p42');
    expect(each).toBeLessThan(150);
  }, 30_000); // wall-clock limit for a busy machine; the real check is the 150 ms per utterance above
});
