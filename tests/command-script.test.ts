import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { emptyContext, runText } from '../src/state/executor';
import type { Lang } from '../src/types';
import { foldNumbers } from '../src/voice/numbers';
import { getLexicon } from '../src/voice/languages';
import { normalize, tokenize } from '../src/voice/normalizer';

/**
 * The recording script (tests/fixtures/human-speech/commands.json): 20
 * commands in each of six languages. Typed exactly, every one must do what it
 * says. When real recordings exist, any miss on them is then the recogniser's.
 */
const { commands } = JSON.parse(readFileSync('tests/fixtures/human-speech/commands.json', 'utf8')) as { commands: { id: string; lang: Lang; text: string; intent: string }[] };

describe('recording script, typed', () => {
  it('has 120 commands, 20 per language', () => {
    expect(commands).toHaveLength(120);
  });
  it.each(commands.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const data = createSeedData(1_000);
    data.settings = { ...data.settings, lang: c.lang };
    const s = c.intent.startsWith('ADD_') ? { data, ctx: emptyContext() } : runText({ data, ctx: emptyContext() }, c.lang === 'en' ? '2 kilo rice and 1 kilo dal' : 'chawal 2 kilo daal 1 kilo', { now: 2_000 });
    const got = runText({ data: s.data, ctx: s.ctx }, c.text, { now: 5_000 }).result.intent;
    if (c.intent.startsWith('ADD_')) expect(got.startsWith('ADD_'), `${c.text} → ${got}`).toBe(true);
    else expect(got, c.text).toBe(c.intent);
  });
});

describe('fused hundreds and thousands', () => {
  const fold = (t: string, l: Lang) => foldNumbers(tokenize(normalize(t)), getLexicon(l)).filter((x) => x.type === 'num').map((x) => (x as { value: number }).value);
  it.each([
    ['నూనె ఒక లీటరు నూట నలభై రూపాయలు', 'te', [1, 140]],
    ['எண்ணெய் ஒரு லிட்டர் நூற்று நாற்பது ரூபாய்', 'ta', [1, 140]],
    ['तेल एक लिटर एकशे चाळीस रुपये', 'mr', [1, 140]],
    ['இரண்டாயிரத்து நானூற்று ஐம்பது', 'ta', [2450]],
    ['দুইশো পঞ্চাশ', 'bn', [250]],
    ['दोनशे पन्नास', 'mr', [250]],
    ['dus rupaye', 'hi', [10]],
    ['ek hazaar do sau pachas', 'hi', [1250]],
  ] as [string, Lang, number[]][])('%s', (t, l, want) => {
    expect(fold(t, l)).toEqual(want);
  });
});
