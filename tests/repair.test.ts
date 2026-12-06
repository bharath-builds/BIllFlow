import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { activeProducts } from '../src/domain/catalog';
import { emptyContext, runText } from '../src/state/executor';
import type { Lang } from '../src/types';
import { cleanGlitches, osaDistance, repairTranscript } from '../src/voice/repair';

function shop(lang: Lang) {
  const data = createSeedData(1_000);
  data.settings = { ...data.settings, lang };
  return data;
}

function repair(lang: Lang, text: string, strict = false) {
  const d = shop(lang);
  return repairTranscript(text, { lang, products: activeProducts(d.products), customers: d.customers, learned: d.learned, strict });
}

/** Intent from a fresh shop; edits and saves start from a bill with chawal and daal. */
function intentOf(lang: Lang, text: string, withBill = false) {
  const data = shop(lang);
  const s = withBill ? runText({ data, ctx: emptyContext() }, lang === 'en' ? '2 kilo rice and 1 kilo dal' : 'chawal 2 kilo daal 1 kilo', { now: 2_000 }) : { data, ctx: emptyContext() };
  return runText({ data: s.data, ctx: s.ctx }, text, { now: 5_000 }).result.intent;
}

describe('transcript repair (near-miss words from speech recognition)', () => {
  it('cleans recogniser glitches', () => {
    expect(cleanGlitches('मैगीी')).toBe('मैगी');
    expect(cleanGlitches('పాాాాాాాాా')).toBe('పా');
  });

  it('counts a swap of two letters as one edit', () => {
    expect(osaDistance('kitan', 'kitna')).toBe(1);
  });

  it('puts right Hindi command words heard almost right', () => {
    expect(repair('hi', 'रमेश का कितन बाकी है')).toBe('रमेश का कितना बाकी है');
    expect(repair('hi', 'वपस लो')).toBe('वापस लो');
    expect(repair('hi', 'नहीं रह दो')).toBe('नहीं रहने दो');
    expect(repair('hi', 'आज का हिस् साब बैटी हो')).toContain('हिसाब');
    expect(repair('en', 'No cancer.')).toBe('no cancel');
  });

  it('turns misheard sentences into the right command', () => {
    expect(intentOf('hi', 'रमेश का कितन बाकी है')).toBe('CHECK_BALANCE');
    expect(intentOf('hi', 'वपस लो', true)).toBe('UNDO');
    expect(intentOf('hi', 'आज का हिस् साब बैटी हो')).toBe('DAILY_SUMMARY');
    expect(intentOf('en', 'No cancer.', true)).toBe('CANCEL');
  });

  it('never guesses money: number, currency and payment words only change on the same sound', () => {
    // "tim" is as close to teen (3) as to tees (30): left as heard.
    expect(repair('hi', 'मगई तीम पकट')).toContain('तीम');
    // Heard close to "khata" (credit) or "rupee": never turned into one.
    expect(repair('hi', 'क्लश मेन')).not.toMatch(/khata|खाता/);
    expect(repair('hi', 'यूपी से')).not.toMatch(/rupee|rupaye/);
    expect(repair('te', 'కాకాాాాాాా')).not.toMatch(/khata/);
  });

  it('does not turn Telugu words into Hindi or English words', () => {
    expect(repair('te', 'వనా కితి సకోండి')).toBe('వనా కితి సకోండి');
  });

  it('leaves understood and typed sentences exactly as they were', () => {
    for (const t of ['kuch meetha sa dena', 'new product Tata Salt 28 rupees a packet stock 50', 'Suresh ke khate mein daal do']) {
      const data = shop('hi');
      const out = runText({ data, ctx: emptyContext() }, t, { now: 5_000 });
      expect(out.command.raw).toBe(t);
    }
  });

  it('only same-sound fixes while a question is open', () => {
    expect(repair('hi', 'वपस लो', true)).toBe('वपस लो');
  });

  it('hears UPI however it is spelled', () => {
    expect(intentOf('hi', 'यूपी से', true)).toBe('SAVE_UPI_BILL');
    expect(intentOf('te', 'యుపిఐ ద్వారా', true)).toBe('SAVE_UPI_BILL');
  });

  it('joins a word split in two when it sounds exactly like one known word', () => {
    expect(repair('ta', 'ஆம ஆம்')).toBe('ஆமாம்');
  });

  it('knows the words of a phrase on their own', () => {
    expect(intentOf('hi', 'सुनीता को याद डिलओ')).toBe('GENERATE_REMINDER');
  });

  it('a same-sound spelling that changes the command wins over the first reading', () => {
    expect(intentOf('hi', 'रमेश के खते में डाल दो', true)).toBe('SAVE_CREDIT_BILL');
    expect(intentOf('mr', 'युपीआयने दिले', true)).toBe('SAVE_UPI_BILL');
  });
});
