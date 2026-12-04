import { PRODUCT_SEEDS } from '../data/products';
import type { Product } from '../types';
import { phoneticKey } from '../voice/matcher';

/**
 * Regional name generation. A shop types "Sona Masoori Rice"; customers say
 * "chawal", "biyyam", "అరిసి". A fixed grocery dictionary maps a product's own
 * words to the everyday names in six languages. It is deterministic and runs
 * offline: no model, no network.
 *
 * Generated names are stored apart from the names the shop typed
 * (`autoAliases`). When two products get the same generated name ("chawal" for
 * two kinds of rice) the assistant asks which one; when a generated name equals
 * a name the shop typed for another product, the typed name wins (see the
 * product index in the parser).
 */

interface DictEntry {
  /** Words in a product's name or other names that identify this kind of product. */
  triggers: string[];
  /** Everyday names to add, across scripts. */
  names: string[];
}

/** Seed aliases too short or too broad to identify a product kind on their own. */
const WEAK_TRIGGERS = new Set(['chai', 'nun', 'chal', 'tel', 'pindi', 'meeth', 'maavu', 'palu', 'paal']);

const isLatin = (s: string) => /^[a-z ]+$/.test(s);

const EXTRA: DictEntry[] = [
  { triggers: ['tomato', 'tomatoes', 'tamatar'], names: ['tamatar', 'tomato', 'टमाटर', 'tamata', 'టమాటా', 'thakkali', 'தக்காளி', 'टोमॅटो', 'টমেটো'] },
  { triggers: ['egg', 'eggs', 'anda', 'ande'], names: ['anda', 'ande', 'egg', 'अंडा', 'अंडे', 'guddu', 'గుడ్డు', 'muttai', 'முட்டை', 'अंडी', 'ডিম'] },
  { triggers: ['ghee', 'ghi'], names: ['ghee', 'ghi', 'घी', 'neyyi', 'నెయ్యి', 'nei', 'நெய்', 'तूप', 'ঘি'] },
  { triggers: ['besan', 'gram flour'], names: ['besan', 'बेसन', 'senaga pindi', 'శనగ పిండి', 'kadalai maavu', 'கடலை மாவு', 'बेसन पीठ', 'বেসন'] },
  { triggers: ['sooji', 'suji', 'rava', 'semolina'], names: ['sooji', 'suji', 'rava', 'सूजी', 'రవ్వ', 'ரவை', 'रवा', 'সুজি'] },
  { triggers: ['bread'], names: ['bread', 'double roti', 'ब्रेड', 'బ్రెడ్', 'ரொட்டி', 'पाव', 'পাউরুটি'] },
  { triggers: ['curd', 'dahi', 'yogurt'], names: ['dahi', 'curd', 'दही', 'perugu', 'పెరుగు', 'thayir', 'தயிர்', 'दही', 'দই'] },
  { triggers: ['jaggery', 'gud', 'gur'], names: ['gud', 'gur', 'jaggery', 'गुड़', 'bellam', 'బెల్లం', 'vellam', 'வெல்லம்', 'गूळ', 'গুড়'] },
];

export const ALIAS_DICTIONARY: DictEntry[] = [
  ...PRODUCT_SEEDS.map((s) => ({
    triggers: s.aliases.filter((a) => isLatin(a) && a.length >= 3 && !WEAK_TRIGGERS.has(a)),
    names: [...new Set([s.name.toLowerCase(), ...s.aliases])],
  })),
  ...EXTRA,
];

const keysOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean).map(phoneticKey).filter((k) => k.length >= 2);

const triggerKeys = ALIAS_DICTIONARY.map((e) => e.triggers.map((t) => keysOf(t)).filter((k) => k.length > 0));

/**
 * Everyday regional names for a product, from its name and the names the shop
 * typed. Names the product already has are left out.
 */
export function generateAliases(product: Pick<Product, 'name' | 'names' | 'aliases'>): string[] {
  const own = [product.name, ...Object.values(product.names), ...product.aliases].filter((x): x is string => Boolean(x));
  const tokens = new Set(own.flatMap(keysOf));
  const have = new Set(own.map((x) => x.normalize('NFC').toLowerCase()));
  const out: string[] = [];
  ALIAS_DICTIONARY.forEach((entry, i) => {
    if (!triggerKeys[i].some((words) => words.every((w) => tokens.has(w)))) return;
    for (const n of entry.names) {
      const v = n.normalize('NFC').toLowerCase();
      if (!have.has(v) && !out.includes(v)) out.push(v);
    }
  });
  return out.slice(0, 40);
}
