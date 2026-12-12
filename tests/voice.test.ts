import { describe, expect, it } from 'vitest';
import { getPack, LANGUAGE_ORDER } from '../src/voice/languages';
import { toSpeechText } from '../src/voice/speechText';
import { voiceQuality } from '../src/voice/synthesis';
import { fresh, say } from './helpers';

describe('voice quality ranking', () => {
  it('prefers natural/neural voices over legacy ones', () => {
    const natural = voiceQuality({ name: 'Microsoft Swara Online (Natural) - Hindi (India)', localService: false });
    const google = voiceQuality({ name: 'Google हिन्दी', localService: false });
    const legacy = voiceQuality({ name: 'eSpeak Hindi', localService: true });
    expect(natural).toBeGreaterThan(legacy);
    expect(google).toBeGreaterThan(legacy);
  });
  it('picks Google हिन्दी over an Apple Enhanced Hindi voice', () => {
    expect(voiceQuality({ name: 'Google हिन्दी', localService: false })).toBeGreaterThan(voiceQuality({ name: 'Lekha (Enhanced)', localService: true }));
  });
});

describe('speech text', () => {
  it('speaks Hindi replies in Devanagari for natural pronunciation', () => {
    expect(toSpeechText('Ramesh ka 920 rupaye baaki hai.', 'hi')).toBe('रमेश का 920 रुपये बाकी है.');
    expect(toSpeechText('Chaar items added. Total 665 rupaye.', 'hi')).toBe('चार आइटम जोड़े. टोटल 665 रुपये.');
  });
  it('keeps unknown names and other languages unchanged', () => {
    expect(toSpeechText('Suresh ka 10 rupaye baaki hai.', 'hi')).toBe('Suresh का 10 रुपये बाकी है.');
    expect(toSpeechText('Ramesh owes 920 rupees.', 'en')).toBe('Ramesh owes 920 rupees.');
  });
  it('covers every word of the main Hindi replies', () => {
    const m = getPack('hi').messages;
    for (const msg of [m.itemsAdded(4, '665'), m.creditSaved('Ramesh', '670', '920'), m.paymentSaved('Ramesh', '200', '720'), m.noSpeech, m.billEmpty, m.summary('670', 1, '200')]) {
      expect(toSpeechText(msg, 'hi'), msg).not.toMatch(/[a-z]{3,}/);
    }
  });
});

describe('help', () => {
  it.each(LANGUAGE_ORDER)('answers help in %s without touching data', (lang) => {
    const s = fresh(lang);
    const word = { hi: 'madad', te: 'సహాయం', ta: 'உதவி', mr: 'मदत', bn: 'সাহায্য', en: 'help' }[lang];
    const r = say(s, word);
    expect(r.last.intent).toBe('HELP');
    expect(r.last.message).toBe(getPack(lang).messages.help);
    expect(r.state.data).toBe(s.data);
  });
});
