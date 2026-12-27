import type { Lang, Unit } from '../../types';
import { bn } from './bn';
import { en } from './en';
import { hi } from './hi';
import { mr } from './mr';
import { SHARED_CURRENCY, SHARED_PER, SHARED_UNITS } from './shared';
import { ta } from './ta';
import { te } from './te';
import { FINALE_KEYWORDS } from './finale';
import type { FinaleKeywordGroup, KeywordGroup, LanguagePack } from './types';

export type { KeywordGroup, LanguagePack, Messages } from './types';

export const LANGUAGES: Record<Lang, LanguagePack> = { hi, te, ta, mr, bn, en };
export const LANGUAGE_ORDER: Lang[] = ['hi', 'te', 'ta', 'mr', 'bn', 'en'];

export function getPack(lang: Lang): LanguagePack {
  return LANGUAGES[lang] ?? hi;
}

/**
 * A merged lexicon. Shopkeepers code-mix freely ("Ramesh ka balance kitna"),
 * so every language's vocabulary is active at once. On conflicts the selected
 * language wins, followed by Hindi and English.
 */
export interface Lexicon {
  numbers: Map<string, number>;
  multipliers: Map<string, number>;
  fractions: Map<string, number>;
  prefixes: Map<string, number>;
  ambiguous: Set<string>;
  units: Map<string, Unit>;
  currency: Set<string>;
  per: Set<string>;
  keywords: Record<KeywordGroup, string[]>;
  /** Every individual word that appears in any keyword phrase. */
  keywordWords: Set<string>;
}

const FINALE_GROUPS: FinaleKeywordGroup[] = [
  'splitRest', 'paidNow', 'cancelBill', 'question', 'periodToday', 'periodYesterday', 'periodWeek', 'periodMonth',
  'metricCash', 'metricCredit', 'metricRepay', 'metricOutstanding', 'metricBills', 'metricSales',
];

/** Command words in one language that name goods in the others: "chai" is "want" in Bengali, "केले" is "did" in Marathi. */
const ONLY_IN: Record<string, Lang> = { chai: 'bn', 'केले': 'mr' };

/** Finale words kept out of the stop-word list, so products and names that contain them still match. */
const NOT_STOP_WORDS: FinaleKeywordGroup[] = ['metricSales'];

const cache = new Map<Lang, Lexicon>();

/** Same canonical form the normaliser produces for spoken input. */
const nfc = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g, '');

export function getLexicon(primary: Lang): Lexicon {
  const hit = cache.get(primary);
  if (hit) return hit;
  // Lowest priority first; later packs overwrite earlier entries.
  const order = LANGUAGE_ORDER.filter((l) => l !== primary && l !== 'hi' && l !== 'en')
    .concat(['en', 'hi'].filter((l) => l !== primary) as Lang[])
    .concat([primary]);
  const lex: Lexicon = {
    numbers: new Map(),
    multipliers: new Map(),
    fractions: new Map(),
    prefixes: new Map(),
    ambiguous: new Set(),
    units: new Map(Object.entries(SHARED_UNITS)),
    currency: new Set(SHARED_CURRENCY),
    per: new Set(SHARED_PER),
    keywords: Object.fromEntries(FINALE_GROUPS.map((g) => [g, [] as string[]])) as unknown as Record<KeywordGroup, string[]>,
    keywordWords: new Set(),
  };
  for (const code of order) {
    const p = LANGUAGES[code];
    for (const [k, v] of Object.entries(p.numbers)) lex.numbers.set(nfc(k), v);
    for (const [k, v] of Object.entries(p.multipliers)) lex.multipliers.set(nfc(k), v);
    for (const [k, v] of Object.entries(p.fractions)) lex.fractions.set(nfc(k), v);
    for (const [k, v] of Object.entries(p.numberPrefixes)) lex.prefixes.set(nfc(k), v);
    for (const [k, v] of Object.entries(p.units)) lex.units.set(nfc(k), v);
    p.ambiguousNumbers.forEach((w) => lex.ambiguous.add(nfc(w)));
    p.currency.forEach((w) => lex.currency.add(nfc(w)));
    p.perWords.forEach((w) => lex.per.add(nfc(w)));
    const finale = FINALE_KEYWORDS[code] ?? {};
    for (const [group, phrases] of [...Object.entries(p.keywords), ...Object.entries(finale)] as [KeywordGroup, string[]][]) {
      const merged = lex.keywords[group] ?? [];
      lex.keywords[group] = merged.concat(phrases.map(nfc));
    }
  }
  // A word only "maybe a number" in another language ("ek" in Bengali) is a plain number
  // where the shop's own language says so ("ek balm" in Hindi is one balm).
  const own = LANGUAGES[primary];
  for (const w of [...lex.ambiguous]) {
    if (Object.keys(own.numbers).some((k) => nfc(k) === w) && !own.ambiguousNumbers.some((a) => nfc(a) === w)) lex.ambiguous.delete(w);
  }
  for (const [group, phrases] of Object.entries(lex.keywords) as [KeywordGroup, string[]][]) {
    if ((NOT_STOP_WORDS as KeywordGroup[]).includes(group)) continue;
    for (const phrase of phrases) for (const w of phrase.split(' ')) lex.keywordWords.add(w);
  }
  for (const [word, home] of Object.entries(ONLY_IN)) if (home !== primary) lex.keywordWords.delete(word);
  // Longest phrases first so "kam kar do" is tried before "kam".
  for (const group of Object.keys(lex.keywords) as KeywordGroup[]) {
    lex.keywords[group] = [...new Set(lex.keywords[group])].sort((a, b) => b.length - a.length);
  }
  cache.set(primary, lex);
  return lex;
}
