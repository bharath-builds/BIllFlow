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

describe('finishing the bill: "bill kar do" and a done word, per language', () => {
  it.each([
    ['hi', 'bill kar do'], ['hi', 'बिल कर दो'], ['hi', 'bill kardo'], ['hi', 'bill banao'], ['hi', 'बिल बनाओ'], ['hi', 'bill de do'],
    ['hi', 'bill final karo'], ['hi', 'बिल काट दो'], ['hi', 'bas'], ['hi', 'बस'], ['hi', 'ho gaya'], ['hi', 'हो गया'],
    ['hi', 'bas itna hi'], ['hi', 'बस इतना ही'], ['hi', 'और कुछ नहीं'], ['hi', 'bas bhai'],
    ['en', 'make the bill'], ['en', 'bill it'], ['en', 'finish'], ['en', "that's all"], ['en', "that's it"], ['en', 'nothing else'],
    ['te', 'bill cheyyi'], ['te', 'బిల్లు చేయి'], ['te', 'బిల్లు వేయండి'], ['te', 'అంతే'], ['te', 'అయిపోయింది'], ['te', 'చాలు'],
    ['ta', 'bill podu'], ['ta', 'பில் போடுங்க'], ['ta', 'அவ்வளவுதான்'],
    ['mr', 'bill kara'], ['mr', 'बिल करा'], ['mr', 'बस'], ['mr', 'झालं'],
    ['bn', 'bill koro'], ['bn', 'বিল করো'], ['bn', 'ব্যস'], ['bn', 'হয়ে গেছে'],
  ] as [Lang, string][])('%s: "%s" saves the bill', (lang, text) => {
    expect(onOpenBill(lang, text)).toBe('SAVE_CASH_BILL');
  });

  it('a done word inside a longer sentence does not save the bill', () => {
    expect(onOpenBill('hi', 'bas 2 kilo cheeni')).not.toBe('SAVE_CASH_BILL');
    expect(onOpenBill('hi', 'cheeni khatam ho gaya')).not.toBe('SAVE_CASH_BILL');
    expect(onOpenBill('te', 'చాలు 2 కిలో పప్పు')).not.toBe('SAVE_CASH_BILL');
  });

  it('"bill kar do" with udhaar words still goes to the account', () => {
    expect(onOpenBill('hi', 'Ramesh ke khate mein bill kar do')).toBe('SAVE_CREDIT_BILL');
    expect(onOpenBill('hi', 'UPI se bill kar do')).toBe('SAVE_UPI_BILL');
  });
});
