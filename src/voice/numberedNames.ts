import type { Product } from '../types';
import { containsPhrase, normalize } from './normalizer';

/**
 * Product names that contain a number: "Dolo 650", "Vicks 25 ml", "Classmate 172 pages".
 * Left alone, "dolo 650 do patta" reads 650 as a quantity. When the whole name is said,
 * it is glued into one word ("dolo650") before numbers are read, and the product index
 * knows the glued form. A name said without its number ("dolo") is matched as before.
 */

/** The glued form of a name with a number in it, or null when it has none. */
export function gluedName(name: string): string | null {
  const n = normalize(name);
  if (!/\d/.test(n) || !/\p{L}/u.test(n)) return null;
  return n.replace(/\s+/g, '');
}

const cache = new WeakMap<Product[], [string, string][]>();

function phrasesOf(products: Product[]): [string, string][] {
  let list = cache.get(products);
  if (list) return list;
  const seen = new Map<string, string>();
  for (const p of products) {
    for (const n of [p.name, ...Object.values(p.names), ...p.aliases]) {
      if (!n) continue;
      const glued = gluedName(n);
      if (glued) seen.set(normalize(n), glued);
    }
  }
  // Longest first: "dolo 650 mg" before "dolo 650".
  list = [...seen].sort((a, b) => b[0].length - a[0].length);
  cache.set(products, list);
  return list;
}

/** Glue every numbered product name said in full in `normalized` text. */
export function glueNumberedNames(normalized: string, products: Product[]): string {
  const list = phrasesOf(products);
  if (!list.length) return normalized;
  let out = normalized;
  for (const [phrase, glued] of list) {
    if (!containsPhrase(out, phrase)) continue;
    out = ` ${out} `.split(` ${phrase} `).join(` ${glued} `).trim();
  }
  return out;
}
