import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { emptyContext, runText } from '../src/state/executor';
import type { Lang } from '../src/types';

/** Intent of `text` said while a bill with two items is open. */
function onOpenBill(lang: Lang, text: string) {
  const data = createSeedData(1_000);
  data.settings = { ...data.settings, lang };
  const s = runText({ data, ctx: emptyContext() }, lang === 'en' ? '2 kilo rice and 1 kilo dal' : 'chawal 2 kilo daal 1 kilo', { now: 2_000 });
  return runText({ data: s.data, ctx: s.ctx }, text, { now: 5_000 }).result.intent;
}

describe('saving the bill, said any common way', () => {
  it.each([
    ['hi', 'सेव कर लो'],
    ['hi', 'save krlo'],
    ['hi', 'bill save krlo'],
    ['hi', 'save kro'],
    ['hi', 'save'],
    ['hi', 'बिल सेव कर लो'],
    ['en', 'save it'],
    ['en', 'save'],
    ['te', 'సేవ్ చేయి'],
    ['te', 'సేవ్'],
  ] as [Lang, string][])('%s: "%s" saves the bill', (lang, text) => {
    expect(onOpenBill(lang, text)).toBe('SAVE_CASH_BILL');
  });

  it('"save" with udhaar or UPI words still goes to that payment', () => {
    expect(onOpenBill('hi', 'Ramesh ke khate mein save karo')).toBe('SAVE_CREDIT_BILL');
    expect(onOpenBill('hi', 'UPI se save karo')).toBe('SAVE_UPI_BILL');
  });
});
