import { describe, expect, it } from 'vitest';
import { keySimilarity, phoneticKey, transliterate } from '../src/voice/matcher';

describe('transliteration and phonetic keys', () => {
  it('transliterates Indic scripts to comparable Latin', () => {
    expect(transliterate('रमेश')).toBe('ramesh');
    expect(transliterate('రమేష్')).toBe('ramesh');
    expect(transliterate('ரமேஷ்')).toBe('ramesh');
  });
  it('maps spelling variants to the same key', () => {
    expect(phoneticKey('chawal')).toBe(phoneticKey('chaawal'));
    expect(phoneticKey('चावल')).toBe(phoneticKey('chaval'));
    expect(phoneticKey('cheeni')).toBe(phoneticKey('chini'));
    expect(phoneticKey('pyaaz')).toBe(phoneticKey('pyaj'));
  });
  it('tolerates attached suffixes on names', () => {
    expect(keySimilarity(phoneticKey('rameshko'), phoneticKey('ramesh'))).toBeGreaterThan(0.8);
  });
  it('does not confuse short unrelated words', () => {
    expect(keySimilarity(phoneticKey('tel'), phoneticKey('dal'))).toBeLessThan(0.6);
    expect(keySimilarity(phoneticKey('chawl'), phoneticKey('cha'))).toBeLessThan(0.8);
  });
});
