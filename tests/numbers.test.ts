import { describe, expect, it } from 'vitest';
import { getLexicon } from '../src/voice/languages';
import { normalize, normalizeDigits } from '../src/voice/normalizer';
import { foldNumbers, parseSpokenNumber } from '../src/voice/numbers';

const hi = getLexicon('hi');
const n = (s: string, lex = hi) => parseSpokenNumber(normalize(s), lex);

describe('spoken number conversion', () => {
  it.each([
    ['teen', 3],
    ['paanch', 5],
    ['das', 10],
    ['do sau pachaas', 250],
    ['sau', 100],
    ['dedh sau', 150],
    ['do hazaar paanch sau', 2500],
    ['saadhe teen', 3.5],
    ['aadha', 0.5],
    ['dhai', 2.5],
    ['two hundred fifty', 250],
    ['fifty five', 55],
    ['half', 0.5],
    ['पचास', 50],
    ['दो सौ', 200],
  ])('%s → %d', (phrase, value) => expect(n(phrase)).toBe(value));

  it('handles Telugu, Tamil, Marathi and Bengali number words', () => {
    expect(n('రెండు వందల యాభై', getLexicon('te'))).toBe(250);
    expect(n('இருநூறு', getLexicon('ta'))).toBe(200);
    expect(n('दोन शे', getLexicon('mr'))).toBe(200);
    expect(n('দুশো', getLexicon('bn'))).toBe(200);
  });

  it('does not merge adjacent digit groups', () => {
    const toks = foldNumbers(['2', '180'], hi);
    expect(toks.map((t) => (t.type === 'num' ? t.value : t.type))).toEqual([2, 180]);
  });

  it('treats "do" as a verb when no quantity follows', () => {
    const toks = foldNumbers(normalize('cheeni hata do').split(' '), hi);
    expect(toks.every((t) => t.type !== 'num')).toBe(true);
    const toks2 = foldNumbers(normalize('do kilo').split(' '), hi);
    expect(toks2[0]).toMatchObject({ type: 'num', value: 2 });
  });
});

describe('normalisation', () => {
  it('converts native-script digits', () => {
    expect(normalizeDigits('२५० ౧౮౦ ১২ ௫')).toBe('250 180 12 5');
  });
  it('splits glued units and currency', () => {
    expect(normalize('Daal 2kg ₹180.')).toBe('daal 2 kg rupaye 180');
    expect(normalize('Rs. 1,200/kg')).toBe('rupaye 1200 per kg');
  });
  it('keeps decimals and turns separators into commas', () => {
    expect(normalize('tel 1.5 litre; atta 2 kilo')).toBe('tel 1.5 litre , atta 2 kilo');
  });
});

describe('unit normalisation', () => {
  it.each([
    ['kilo', 'kg'], ['kg', 'kg'], ['kilogram', 'kg'], ['किलो', 'kg'], ['కిలోలు', 'kg'], ['কেজি', 'kg'],
    ['gram', 'g'], ['litre', 'l'], ['ltr', 'l'], ['लीटर', 'l'], ['packet', 'packet'], ['pcs', 'piece'], ['dozen', 'dozen'], ['darjan', 'dozen'],
  ])('%s → %s', (word, unit) => {
    const [t] = foldNumbers([normalize(word)], hi);
    expect(t).toMatchObject({ type: 'unit', unit });
  });
});
