import type { Customer, LearnedItem, Product, Lang } from '../types';
import { activeLearned } from '../domain/learning';
import { getLexicon, LANGUAGES } from './languages';
import { isUseWord } from '../domain/uses';
import { FINALE_KEYWORDS } from './languages/finale';
import { phoneticKey } from './matcher';
import { ORDINARY_WORDS, UPI_WORDS } from './parser';
import { normalize, tokenize } from './normalizer';

/**
 * Repairs near-miss words from speech recognition before the parser reads
 * them. Recognisers often get a word almost right — "कितन" for kitna, "वपस"
 * for wapas, "हिस् साब" for hisaab, "मैगीी" for Maggi — and the parser only
 * knows exact words. Each word that is not already known is compared, by
 * sound, with the words this app understands (commands, units, currency)
 * and replaced only when one is clearly closest. Product and customer names
 * are protected but never targets: the parser matches those itself and asks
 * "Do you mean …?" when unsure.
 *
 * Money is never guessed: number words, currency, payment words (cash,
 * khata, UPI) and words that commit a bill (haan, clear) are only replaced
 * when they sound exactly the same (a doubled mark, a different spelling),
 * never by a near miss, so "tim" is not turned into "teen" or "tees".
 */

export interface RepairContext {
  lang: Lang;
  products: Product[];
  customers: Customer[];
  learned?: LearnedItem[];
  /** While a question is open (a new product's name, yes/no), only same-sound fixes. */
  strict?: boolean;
  /** With strict: the words of known phrases count as known words too (no question is open). */
  phraseWords?: boolean;
}

/** exact: same-sound fixes only (numbers, and words that move money or commit a bill); word: near misses too. */
type Kind = 'exact' | 'word';

/** Keyword groups where a wrong guess would move money or commit something: never guessed from a near miss. */
const EXACT_GROUPS = new Set(['cash', 'credit', 'payment', 'paidNow', 'splitRest', 'confirm', 'clear', 'cancelBill', 'finishBill']);
interface Entry {
  surface: string;
  key: string;
  kind: Kind;
  lang: Lang;
  /** 'latin' or the Unicode block of the phrase's script. */
  script: string;
}

/** The parser's phonetic key, with a few more foldings that recognisers blur. */
export function soundKey(text: string): string {
  return phoneticKey(text)
    // The English letter U, written in Indic scripts as "yu" (यूपी, యుపిఐ).
    .replace(/^yu/, 'u')
    .replace(/c(?!h)/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/ai|ei/g, 'e')
    .replace(/(.)\1+/g, '$1');
}

/** Optimal string alignment distance: like Levenshtein, but a swap of two letters costs 1. */
export function osaDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  return 1 - osaDistance(a, b) / Math.max(a.length, b.length);
}

/** How close a near miss must be, by length: short words need to be closer. */
function threshold(keyLength: number): number {
  if (keyLength <= 3) return 1.01; // never fuzzy
  if (keyLength <= 5) return 0.75;
  return 0.7;
}

/** Recogniser glitches: a letter repeated many times, doubled vowel signs, stray marks. */
export function cleanGlitches(text: string): string {
  return (
    text
      .normalize('NFC')
      // A run of the same letter or sign (whisper's "కాాాాాా…"): keep one.
      .replace(/(\p{L}|\p{M})\1{2,}/gu, '$1')
      // The same vowel sign or nasal mark twice in a row: "मैगीी" → "मैगी", "पांंच" → "पांच".
      .replace(/(\p{M})\1+/gu, '$1')
      // Two different vowel signs on one letter ("साौ", "मेंींद"): keep the first.
      .replace(/([ा-ौா-ௌా-ౌা-ৌ])[ा-ौா-ௌా-ౌা-ৌ]+/gu, '$1')
  );
}

let vocabCache: { lang: Lang; products: Product[]; customers: Customer[]; learned?: LearnedItem[]; entries: Entry[]; known: Set<string> } | null = null;

/** Latin, or the script of the first native letter. */
function scriptOf(s: string): string {
  const m = /\p{Script=Devanagari}|\p{Script=Bengali}|\p{Script=Tamil}|\p{Script=Telugu}|\p{Script=Gujarati}|\p{Script=Gurmukhi}|\p{Script=Kannada}|\p{Script=Malayalam}/u.exec(s);
  if (!m) return 'latin';
  const cp = m[0].codePointAt(0)!;
  return String(cp & ~0x7f);
}

function vocabulary(ctx: RepairContext): { entries: Entry[]; known: Set<string> } {
  const c = vocabCache;
  if (c && c.lang === ctx.lang && c.products === ctx.products && c.customers === ctx.customers && c.learned === ctx.learned) return c;
  const lex = getLexicon(ctx.lang);
  const entries: Entry[] = [];
  const known = new Set<string>();
  const protect = (raw: string | undefined) => {
    for (const w of tokenize(raw ? normalize(raw) : '')) known.add(w);
  };
  const add = (raw: string | undefined, kind: Kind, lang: Lang) => {
    const surface = raw ? normalize(raw) : '';
    if (!surface) return;
    protect(surface);
    const key = soundKey(surface.replace(/ /g, ''));
    if (key) entries.push({ surface, key, kind, lang, script: scriptOf(surface) });
  };
  // Every word the parser knows, in any language, is left alone.
  for (const m of [lex.numbers, lex.multipliers, lex.fractions, lex.prefixes, lex.units]) for (const k of m.keys()) protect(k);
  for (const k of [...lex.currency, ...lex.per]) protect(k);
  for (const phrases of Object.values(lex.keywords)) for (const p of phrases) protect(p);
  for (const p of ctx.products) {
    protect(p.name);
    for (const n of Object.values(p.names ?? {})) protect(n);
    for (const a of p.aliases ?? []) protect(a);
  }
  for (const cu of ctx.customers) protect(cu.name);
  for (const l of activeLearned(ctx.learned)) protect(l.phrase);
  // Replacements come only from the shop's language, English and Hindi (the code-mixed words shopkeepers use).
  const langs = [...new Set<Lang>([ctx.lang, 'en', 'hi'])];
  for (const code of langs) {
    const p = LANGUAGES[code];
    const heard = new Map<string, Set<number>>();
    for (const [k, v] of Object.entries(p.numbers)) heard.set(soundKey(k), (heard.get(soundKey(k)) ?? new Set()).add(v));
    // A sound two numbers share ("চব্বিশ" 24, "ছাব্বিশ" 26) is never the correction for a misspelt word.
    for (const k of Object.keys(p.numbers)) if (heard.get(soundKey(k))!.size === 1) add(k, 'exact', code);
      else protect(k);
    for (const m of [p.multipliers, p.fractions, p.numberPrefixes]) for (const k of Object.keys(m)) add(k, 'exact', code);
    for (const k of Object.keys(p.units)) add(k, 'word', code);
    for (const k of p.currency) add(k, 'exact', code);
    for (const k of p.perWords) add(k, 'word', code);
    const finale = FINALE_KEYWORDS[code] ?? {};
    for (const [group, phrases] of [...Object.entries(p.keywords), ...Object.entries(finale)]) for (const k of phrases ?? []) add(k, EXACT_GROUPS.has(group) ? 'exact' : 'word', code);
  }
  // UPI and app names: the same in every language; a payment word, so same-sound only.
  for (const k of UPI_WORDS) add(k, 'exact', ctx.lang);
  vocabCache = { lang: ctx.lang, products: ctx.products, customers: ctx.customers, learned: ctx.learned, entries, known };
  return vocabCache;
}

/**
 * Returns the transcript with near-miss words replaced, or the same text when
 * nothing needed fixing (as given, not normalised). Words already known are never touched.
 */
export function repairTranscript(raw: string, ctx: RepairContext): string {
  const cleaned = cleanGlitches(raw);
  const text = normalize(cleaned);
  const tokens = tokenize(text);
  if (!tokens.length) return raw;
  const { entries, known } = vocabulary(ctx);
  // A word spelled differently but sounding the same as a known word: use the known spelling.
  const sameSound = new Map<string, string>();
  const register = (surface: string, key: string, e: Entry) => {
    for (const k of [`${e.script}|${key}`, ...(e.script === 'latin' ? [`latin:${e.lang}|${key}`] : [])]) if (!sameSound.has(k)) sameSound.set(k, surface);
  };
  for (const e of entries) if (!e.surface.includes(' ')) register(e.surface, e.key, e);
  // The words of a phrase ("yaad dilao") on their own, after every whole word has had its turn;
  // not while a question is open, so a new product's name is changed only to a whole known word.
  for (const e of entries) {
    if ((ctx.strict && !ctx.phraseWords) || !e.surface.includes(' ')) continue;
    for (const w of e.surface.split(' ')) {
      const key = soundKey(w);
      if (key.length >= 3) register(w, key, e);
    }
  }
  const sameSoundOf = (key: string, script: string) => sameSound.get(`${script}|${key}`) ?? (script === 'latin' ? undefined : sameSound.get(`latin:${ctx.lang}|${key}`));

  const out: string[] = [];
  let changed = cleaned !== raw.normalize('NFC');
  for (let i = 0; i < tokens.length; ) {
    const tok = tokens[i];
    // "केस" is hair, not "cash": a word about what goods are for is left as said.
    if (known.has(tok) || /^[\d.,]+$/.test(tok) || tok === ',' || isUseWord(tok)) {
      out.push(tok);
      i++;
      continue;
    }
    const script = scriptOf(tok);
    const exact = sameSoundOf(soundKey(tok), script);
    if (exact) {
      out.push(exact);
      changed ||= exact !== tok;
      i++;
      continue;
    }
    // A word split in two that sounds exactly like one known word: "ஆம ஆம்" → "ஆமாம்".
    let joined: { surface: string; span: number } | null = null;
    for (let span = 2; span <= 3 && i + span <= tokens.length; span++) {
      const window = tokens.slice(i, i + span);
      if (window.slice(1).some((w) => /^[\d.,]+$/.test(w) || w === ',')) break;
      const key = soundKey(window.join(''));
      const hit = key.length >= 4 ? sameSoundOf(key, script) : undefined;
      if (hit) joined = { surface: hit, span };
    }
    if (joined) {
      out.push(joined.surface);
      changed = true;
      i += joined.span;
      continue;
    }
    // Everyday shop words are never a near miss: "বোতল" is a bottle, not a misheard "total".
    if (ctx.strict || ORDINARY_WORDS.has(tok)) {
      out.push(tok);
      i++;
      continue;
    }
    // Try this word alone, and joined with the next one or two (split words: "हिस् साब").
    let best: { entry: Entry; score: number; span: number } | null = null;
    const scoreByKey = new Map<string, number>();
    for (let span = 1; span <= 3 && i + span <= tokens.length; span++) {
      const window = tokens.slice(i, i + span);
      // Never swallow a digit or a separator into a word.
      if (window.slice(1).some((w) => /^[\d.,]+$/.test(w) || w === ',')) break;
      const key = soundKey(window.join(''));
      if (key.length < 4) continue;
      for (const e of entries) {
        if (e.key.length < 4) continue;
        // A word heard in one script is replaced only by a word in that script, or by one of
        // the shop's own language written in Latin letters (the Hindi pack is mostly Latin).
        if (e.script !== script && !(e.script === 'latin' && (script === 'latin' || e.lang === ctx.lang))) continue;
        const s = similarity(key, e.key);
        if (s < threshold(Math.min(key.length, e.key.length))) continue;
        // Money and commit words are never the replacement, but they still count as rivals:
        // a word that sounds about as much like "cash" as like anything else is left as heard.
        if (s > (scoreByKey.get(e.key) ?? 0)) scoreByKey.set(e.key, s);
        if (e.kind !== 'word') continue;
        // Prefer the higher score; on a tie, the shorter window (fewer words consumed).
        if (!best || s > best.score + 1e-9) best = { entry: e, score: s, span };
      }
    }
    if (best) {
      // Ambiguous between two different words: leave it as heard.
      const rival = Math.max(0, ...[...scoreByKey].filter(([k]) => k !== best!.entry.key).map(([, s]) => s));
      if (best.score - rival >= 0.05) {
        out.push(best.entry.surface);
        changed = true;
        i += best.span;
        continue;
      }
    }
    out.push(tok);
    i++;
  }
  return changed ? out.join(' ') : raw;
}
