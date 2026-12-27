import type { Lexicon } from './languages';
import type { Token } from './numbers';

/**
 * Ways of saying how much that belong to the whole sentence, not to one item. Rewritten into the plain
 * "quantity, item, quantity, item" order before items are read.
 */
interface Reader {
  lex: Lexicon;
  /** How sure the catalogue is that these words name a product (0 when none). */
  score(words: string[]): number;
  isStop(word: string): boolean;
}

/** "dono", "రెండేసి": the amount is for each thing named. */
const BOTH = new Set(['dono', 'dono ko', 'दोनों', 'both', 'రెండూ', 'rendu kuda', 'చెరో', 'chero']);
const EACH: Record<string, number> = { okkokka: 1, 'ఒక్కొక్క': 1, 'ఒక్కో': 1, rendesi: 2, 'రెండేసి': 2, moodesi: 3, 'మూడేసి': 3, nalugesi: 4, 'నాలుగేసి': 4, aidesi: 5, 'ఐదేసి': 5 };
const FILL = new Set(['of', 'the', 'a', 'an']);
const NAMED = 0.8;

type Num = Extract<Token, { type: 'num' }>;
type UnitToken = Extract<Token, { type: 'unit' }>;

/** Where the shared amount is said, and what it is; null when the sentence has none. */
function sharedAmount(tokens: Token[]): { from: number; to: number; amount: Token[] } | null {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const third = tokens[i + 2];
    // "do do kilo", "రెండు రెండు కిలోలు"
    if (t.type === 'num' && next?.type === 'num' && next.value === t.value && third?.type === 'unit') return { from: i, to: i + 3, amount: [t, third] };
    // "two kilos each", "a kilo each" (never "20 rupees each", a rate)
    if (t.type === 'unit' && next?.type === 'per' && next.text === 'each') {
      const n = tokens[i - 1]?.type === 'num' ? (tokens[i - 1] as Num) : null;
      return { from: n ? i - 1 : i, to: i + 2, amount: [n ?? { type: 'num', value: 1, text: '1', spokenWord: false }, t] };
    }
    if (t.type === 'word' && EACH[t.text] && next?.type === 'unit') return { from: i, to: i + 2, amount: [{ type: 'num', value: EACH[t.text], text: t.text, spokenWord: true }, next as UnitToken] };
    if (t.type === 'word' && BOTH.has(t.text) && next?.type === 'num' && third?.type === 'unit') return { from: i, to: i + 3, amount: [next, third] };
  }
  return null;
}

/** "aloo aur pyaaz do do kilo", "potatoes and onions two kilos each": the amount goes to every item. */
export function shareAmount(tokens: Token[], r: Reader): Token[] {
  const shared = sharedAmount(tokens);
  if (!shared) return tokens;
  const rest = [...tokens.slice(0, shared.from), { type: 'sep', text: ',' } as Token, ...tokens.slice(shared.to)];
  const plain = [...tokens.slice(0, shared.from), ...shared.amount, ...tokens.slice(shared.to)];
  // Another number or a price in the sentence: each item has its own amount after all.
  if (rest.some((t) => t.type === 'num' || t.type === 'cur')) return plain;
  const names: string[][] = [];
  let run: string[] = [];
  const flush = () => {
    let unknown: string[] = [];
    for (let i = 0; i < run.length; ) {
      let n = Math.min(3, run.length - i);
      while (n > 0 && r.score(run.slice(i, i + n)) < (n > 1 ? 1 : NAMED)) n--;
      if (n) {
        if (unknown.length) names.push(unknown);
        unknown = [];
        names.push(run.slice(i, i + n));
      } else unknown.push(run[i]);
      i += n || 1;
    }
    if (unknown.length) names.push(unknown);
    run = [];
  };
  for (const t of rest) {
    if (t.type === 'word' && !r.isStop(t.text) && !FILL.has(t.text)) run.push(t.text);
    else if (t.type === 'sep' || (t.type === 'word' && r.lex.keywords.separator.includes(t.text))) flush();
  }
  flush();
  if (names.length < 2) return plain;
  // Words of the request itself ("add", "kar do") are kept at the end, where they name nothing.
  const said = new Set(names.flat());
  const others = rest.filter((t) => t.type === 'word' && !said.has(t.text) && !FILL.has(t.text) && !r.lex.keywords.separator.includes(t.text));
  return [...names.flatMap((n, i) => [...(i ? [{ type: 'sep', text: ',' } as Token] : []), ...shared.amount, ...n.map((text) => ({ type: 'word', text }) as Token)]), ...others];
}

/**
 * "dahi do, bread ek": Hindi "do" is "give" or "two". Beside another item counted the same way (name, then
 * number) it is two. "daal do" (put it in) and "de do" are left alone.
 */
export function countDo(tokens: Token[], r: Reader): Token[] {
  const ends = (i: number) => {
    const n = tokens[i + 1];
    return !n || n.type === 'sep' || (n.type === 'word' && r.lex.keywords.separator.includes(n.text));
  };
  const named = (i: number) => {
    const p = tokens[i - 1];
    return p?.type === 'word' && !['daal', 'dal', 'डाल'].includes(p.text) && !r.isStop(p.text) && r.score([p.text]) >= NAMED;
  };
  const isDo = (t: Token) => t.type === 'word' && (t.text === 'do' || t.text === 'दो');
  if (!tokens.some(isDo) || !tokens.some((t, i) => t.type === 'num' && ends(i) && named(i))) return tokens;
  return tokens.map((t, i) => (isDo(t) && ends(i) && named(i) ? { type: 'num', value: 2, text: t.text, spokenWord: true } : t));
}
