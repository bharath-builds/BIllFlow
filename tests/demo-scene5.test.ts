import { describe, expect, it } from 'vitest';
import { fresh, payable, say } from './helpers';

const lines = (s: ReturnType<typeof fresh>) => s.data.draft.items.map((i) => [i.productId, i.qtyMilli]);

describe('FINALE_DEMO scene 5 on the demo shop (parser only, no AI model)', () => {
  it('Round 2 sentence still totals ₹665', () => {
    const { state } = say(fresh('hi'), 'Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140');
    expect(payable(state)).toBe(66_500);
  });
  it('kapde dhone wala powder → Surf Excel', () => {
    const { state } = say(fresh('hi'), 'kapde dhone wala powder');
    expect(lines(state)).toEqual([['p_surf', 1000]]);
  });
  it('pakode banane wala aata → Besan, not Atta', () => {
    const { state } = say(fresh('hi'), 'pakode banane wala aata');
    expect(lines(state)).toEqual([['p_besan', 1000]]);
  });
  it('ek litre fortune tel → the shop\'s oil', () => {
    // The demo shop sells one oil ("Tel"), so the brand word is not needed to find it.
    const { state } = say(fresh('hi'), 'ek litre fortune tel');
    expect(lines(state)).toEqual([['p_tel', 1000]]);
  });
  it('plain atta still means Atta', () => {
    const { state } = say(fresh('hi'), 'atta 2 kilo');
    expect(lines(state)).toEqual([['p_atta', 2000]]);
  });
});
