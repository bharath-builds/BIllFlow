import { describe, expect, it } from 'vitest';
import { say, speakAmount, speakQty, toSpokenText } from '../src/voice/spoken';
import type { Lang } from '../src/types';

const LANGS: Lang[] = ['hi', 'te', 'ta', 'mr', 'bn', 'en'];

describe('spoken numbers (financial clarity first)', () => {
  it('reads the brief’s hard amounts in English', () => {
    expect(speakAmount(1500, 'en')).toBe('fifteen rupees');
    expect(speakAmount(5000, 'en')).toBe('fifty rupees');
    expect(speakAmount(15000, 'en')).toBe('one hundred and fifty rupees');
    expect(speakAmount(150000, 'en')).toBe('one thousand five hundred rupees');
    expect(speakAmount(12500000, 'en')).toBe('one lakh twenty five thousand rupees');
    expect(speakAmount(9950, 'en')).toBe('ninety nine rupees and fifty paise');
    expect(speakAmount(245000, 'en')).toBe('two thousand four hundred and fifty rupees');
  });

  it('Hindi', () => {
    expect(speakAmount(1500, 'hi')).toBe('पंद्रह रुपये');
    expect(speakAmount(5000, 'hi')).toBe('पचास रुपये');
    expect(speakAmount(15000, 'hi')).toBe('एक सौ पचास रुपये');
    expect(speakAmount(150000, 'hi')).toBe('एक हज़ार पाँच सौ रुपये');
    expect(speakAmount(12500000, 'hi')).toBe('एक लाख पच्चीस हज़ार रुपये');
    expect(speakAmount(9950, 'hi')).toBe('निन्यानवे रुपये और पचास पैसे');
    expect(speakQty(1500, 'kg', 'hi')).toBe('डेढ़ किलो');
    expect(speakQty(250000, 'g', 'hi')).toBe('दो सौ पचास ग्राम');
    expect(speakQty(750000, 'ml', 'hi')).toBe('सात सौ पचास मिलीलीटर');
    expect(speakQty(1250, 'kg', 'hi')).toBe('एक किलो दो सौ पचास ग्राम');
  });

  it('Telugu uses combining forms before rupees', () => {
    expect(speakAmount(15000, 'te')).toBe('నూట యాభై రూపాయలు');
    expect(speakAmount(150000, 'te')).toBe('వెయ్యి ఐదు వందల రూపాయలు');
    expect(speakAmount(245000, 'te')).toBe('రెండు వేల నాలుగు వందల యాభై రూపాయలు');
    expect(speakAmount(12500000, 'te')).toBe('లక్ష ఇరవై ఐదు వేల రూపాయలు');
    expect(speakQty(1500, 'kg', 'te')).toBe('ఒకటిన్నర కిలోలు');
  });

  it('Tamil', () => {
    expect(speakAmount(15000, 'ta')).toBe('நூற்று ஐம்பது ரூபாய்');
    expect(speakAmount(150000, 'ta')).toBe('ஆயிரத்து ஐநூறு ரூபாய்');
    expect(speakQty(2500, 'kg', 'ta')).toBe('இரண்டரை கிலோ');
  });

  it('Marathi and Bengali', () => {
    expect(speakAmount(25000, 'mr')).toBe('दोनशे पन्नास रुपये');
    expect(speakQty(1500, 'kg', 'mr')).toBe('दीड किलो');
    expect(speakAmount(18000, 'bn')).toBe('একশো আশি টাকা');
    expect(speakQty(2500, 'kg', 'bn')).toBe('আড়াই কেজি');
  });

  it('never leaves a digit in any language', () => {
    for (const lang of LANGS) {
      for (const paise of [0, 1, 50, 100, 1500, 5000, 9950, 15000, 150000, 245000, 12500000, 999999999]) expect(speakAmount(paise, lang)).not.toMatch(/\d/);
      for (const [m, u] of [[1500, 'kg'], [250000, 'g'], [750000, 'ml'], [3000, 'packet'], [2500, 'piece']] as const) expect(speakQty(m, u, lang)).not.toMatch(/\d/);
      expect(toSpokenText('Daal 2 kg ₹180. Total ₹1,25,000.50, bill #12', lang)).not.toMatch(/\d/);
    }
  });

  it('15 and 50, 150 and 1500 never read alike', () => {
    for (const lang of LANGS) {
      expect(say(15, lang)).not.toBe(say(50, lang));
      expect(speakAmount(15000, lang)).not.toBe(speakAmount(150000, lang));
    }
  });

  it('reads the language packs’ "N rupaye" replies as amounts', () => {
    expect(toSpokenText('Total 665.50 rupaye.', 'hi')).toBe('Total छह सौ पैंसठ रुपये और पचास पैसे.');
    expect(toSpokenText('మొత్తం 180 రూపాయలు.', 'te')).toBe('మొత్తం నూట ఎనభై రూపాయలు.');
    expect(toSpokenText('மொத்தம் 2450 ரூபாய்.', 'ta')).not.toMatch(/\d|ரூபாய் ரூபாய்/);
  });

  it('rewrites replies', () => {
    expect(toSpokenText('Daal 2 kg added. Total ₹180.', 'en')).toBe('Daal two kilos added. Total one hundred and eighty rupees.');
  });
});

describe('found by generating the voice samples from real replies', () => {
  it('reads quantities written with native unit words', () => {
    expect(toSpokenText('గోధుమ పిండి 1.5 కిలో', 'te')).toBe('గోధుమ పిండి ఒకటిన్నర కిలోలు');
    expect(toSpokenText('கோதுமை மாவு 1.5 கிலோ', 'ta')).toBe('கோதுமை மாவு ஒன்றரை கிலோ');
    expect(toSpokenText('कणीक 1.5 किलो', 'mr')).toBe('कणीक दीड किलो');
    expect(toSpokenText('আটা 1.5 কেজি', 'bn')).toBe('আটা দেড় কেজি');
  });
  it('says Marathi hundreds and Tamil thousands the native way', () => {
    expect(say(180, 'mr')).toBe('एकशे ऐंशी');
    expect(say(100, 'mr')).toBe('शंभर');
    expect(say(2450, 'ta')).toBe('இரண்டாயிரத்து நானூற்று ஐம்பது');
    expect(say(5000, 'ta')).toBe('ஐயாயிரம்');
    expect(say(25000, 'ta')).toBe('இருபத்து ஐந்து ஆயிரம்');
  });
  it('capitalises an English sentence that starts with an amount', () => {
    expect(toSpokenText('UPI bill saved. 99.50 rupees.', 'en')).toBe('U P I bill saved. Ninety nine rupees and fifty paise.');
  });
});
