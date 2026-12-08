import { afterEach, describe, expect, it, vi } from 'vitest';
import { toSpeechText } from '../src/voice/speechText';
import { toSpokenText } from '../src/voice/spoken';
import { hasVoiceFor, pickVoice, voiceKind } from '../src/voice/synthesis';
import type { Lang } from '../src/types';

const spoken = (text: string, lang: Lang) => toSpeechText(toSpokenText(text, lang), lang);

describe('abbreviations are spelled out, not read as words', () => {
  it('UPI is said letter by letter in every language', () => {
    expect(spoken('UPI bill save ho gaya. 480 rupaye.', 'hi')).toBe('यू पी आई बिल सेव हो गया. चार सौ अस्सी रुपये.');
    expect(spoken('UPI bill saved.', 'en')).toBe('U P I bill saved.');
    expect(spoken('UPI బిల్లు సేవ్ అయింది.', 'te')).toBe('యూ పీ ఐ బిల్లు సేవ్ అయింది.');
    expect(spoken('UPI', 'ta')).toBe('யு பி ஐ');
    expect(spoken('UPI', 'mr')).toBe('यू पी आय');
    expect(spoken('UPI', 'bn')).toBe('ইউ পি আই');
  });

  it('sizes and names with letters are spelled; a shop’s own capitals are left alone', () => {
    expect(spoken('Shirt (XL) 2 piece', 'hi')).toContain('एक्स एल');
    expect(spoken('A4 kagaz 1 packet', 'hi')).toMatch(/^ए चार /);
    expect(spoken('ORS', 'en')).toBe('O R S');
    expect(spoken('LUX 2', 'hi')).toBe('LUX दो');
    expect(spoken('Pay upi later', 'en')).toBe('Pay upi later');
  });
});

describe('Marathi is spoken even on devices without a Marathi voice', () => {
  const voice = (name: string, lang: string) => ({ name, lang, voiceURI: name, localService: true, default: false }) as SpeechSynthesisVoice;
  const install = (voices: SpeechSynthesisVoice[]) => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: vi.fn(), cancel: vi.fn() });
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
  };
  afterEach(() => vi.unstubAllGlobals());

  it('a Hindi voice reads Marathi (same script) when there is no Marathi voice', () => {
    install([voice('Lekha', 'hi-IN'), voice('Geeta', 'te-IN')]);
    expect(pickVoice('mr-IN')?.name).toBe('Lekha');
    expect(hasVoiceFor('mr-IN')).toBe(true);
    expect(voiceKind('mr-IN')).toBe('related');
  });

  it('a Marathi voice, when installed, wins', () => {
    install([voice('Lekha', 'hi-IN'), voice('Marathi', 'mr-IN')]);
    expect(pickVoice('mr-IN')?.name).toBe('Marathi');
    expect(voiceKind('mr-IN')).toBe('own');
  });

  it('no stand-in for languages in another script', () => {
    install([voice('Lekha', 'hi-IN')]);
    expect(pickVoice('te-IN')).toBeNull();
    expect(voiceKind('te-IN')).toBe('none');
  });
});
