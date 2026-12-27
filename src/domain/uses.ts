import type { Product } from '../types';
import { phoneticKey } from '../voice/matcher';

/**
 * Goods asked for by what they do: "कपडे धुवायची पावडर", "பாத்திரம் கழுவ சோப்பு", "মশার জন্য কিছু".
 *
 * Indian languages change the end of a word, not its start (துவைக்க, துவைக்கிற, துவைக்கும்), so a use is
 * written as the beginnings of its words, and every one of them must be said, in any order. "$" marks a
 * whole word: "মশা$" is a mosquito, while "মশারি" is a mosquito net.
 *
 * Written from general knowledge of Indian shops, not from benchmark sentences. A use is weaker than a
 * name: the parser reads it only when no product was named outright.
 */
export type UseStems = readonly string[];

interface UseEntry {
  /** Words in a product's name that identify this kind of product. */
  triggers: string[];
  uses: string[];
}

const USES: UseEntry[] = [
  {
    triggers: ['surf', 'ariel', 'tide', 'rin', 'wheel', 'ghadi', 'detergent', 'washing powder'],
    uses: ['kapd sabun', 'कपड साबुन', 'బట్టల సబ్బు', 'battal sabbu', 'clothes soap', 'kapd dho', 'कपड धो', 'कपड धु', 'బట్టల ఉతక', 'బట్టల ఉతి', 'battal uti', 'battal utak', 'துணி துவை', 'துணி வெளு', 'thuni thuvai', 'কাপড কাচ', 'কাপড ধো', 'জামাকাপড কাচ', 'জামাকাপড ধো', 'জামা কাচ', 'kapor kach', 'clothes wash'],
  },
  {
    triggers: ['vim', 'pril', 'exo', 'dishwash'],
    uses: ['bartan sabun', 'बर्तन साबुन', 'గిన్నెల సబ్బు', 'ginnel sabbu', 'bartan dho', 'bartan maanj', 'bartan manj', 'बर्तन धो', 'बर्तन मांज', 'बर्तन माँज', 'గిన్నెల తోమ', 'గిన్నెల కడ', 'ginnel tom', 'ginnel kad', 'பாத்திர தேய்', 'பாத்திர கழுவ', 'பாத்திர விளக்', 'paathiram thei', 'pathiram kaluv', 'भांडी घास', 'भांडी धु', 'भांड्यां घास', 'bhandi ghas', 'বাসন মাজ', 'বাসন ধো', 'থালাবাসন', 'bason maj', 'utensils', 'dishes wash', 'dishes clean', 'vessels wash'],
  },
  {
    triggers: ['lux', 'lifebuoy', 'santoor', 'dove', 'cinthol', 'hamam', 'pears'],
    uses: ['nahan', 'नहान', 'స్నాన సబ్బు', 'குளிக்க சோப்பு', 'குளிக்கிற சோப்பு', 'குளியல்', 'अंघोळ', 'आंघोळ', 'anghol', 'স্নান সাবান', 'স্নানের সাবান', 'গায়ে সাবান', 'bath soap'],
  },
  {
    triggers: ['handwash', 'hand wash'],
    uses: ['haath dho', 'हाथ धो', 'చేతుల కడ', 'చేతులు కడ', 'கை கழுவ', 'हात धु', 'হাত ধো', 'hands wash'],
  },
  {
    triggers: ['colgate', 'pepsodent', 'closeup', 'toothpaste'],
    uses: ['daant maanj', 'daant saaf', 'दांत मांज', 'दांत साफ', 'दाँत साफ', 'పళ్ళు తోమ', 'పళ్లు తోమ', 'பல் தேய்', 'பல் துலக்', 'பல் விளக்', 'pal thei', 'दात घास', 'dat ghas', 'দাঁত মাজ', 'dant maj', 'teeth brush', 'teeth clean'],
  },
  {
    triggers: ['shampoo', 'clinic plus', 'sunsilk'],
    uses: ['baal dho', 'बाल धो', 'सिर धो', 'జుట్టు కడ', 'తలస్నాన', 'తల స్నాన', 'தலைக்கு குளி', 'தலை குளி', 'முடி கழுவ', 'தலைமுடி கழுவ', 'केस धु', 'केसांना शाम्पू', 'kes dhu', 'চুল ধো', 'chul dho', 'hair wash'],
  },
  {
    triggers: ['parachute', 'coconut oil', 'hair oil'],
    uses: ['baal tel', 'बाल तेल', 'జుట్టు నూనె', 'తలకు నూనె', 'முடி எண்ணெய்', 'தலை எண்ணெய்', 'தலைக்கு எண்ணெய்', 'केस तेल', 'केसां तेल', 'চুল তেল', 'মাথা তেল', 'hair oil'],
  },
  {
    triggers: ['agarbatti', 'incense'],
    uses: ['పూజ', 'பூஜை', 'பூசை', 'சாமி கும்பிட', 'पूजा$', 'पूजेसाठी', 'पूजेची', 'पूजेला', 'देवापुढे', 'পুজো', 'পূজা', 'pujo'],
  },
  {
    triggers: ['matchbox', 'matches'],
    uses: ['chulha jala', 'चूल्हा जला', 'పొయ్యి వెలిగ', 'స్టవ్ వెలిగ', 'அடுப்பு பற்ற', 'விளக்கு ஏற்ற', 'चूल पेटव', 'गॅस पेटव', 'দিয়া জ্বাল', 'উনুন জ্বাল', 'উনুন ধরা', 'গ্যাস জ্বাল', 'stove light'],
  },
  {
    triggers: ['candle'],
    uses: ['bijli ja', 'बिजली जा', 'కరెంట్ పో', 'కరెంటు పో', 'கரண்ட் போ', 'கரெண்ட் போ', 'लाईट गे', 'लाइट गे', 'वीज गे', 'লোডশেডিং', 'কারেন্ট গে', 'কারেন্ট চলে', 'power cut'],
  },
  {
    triggers: ['harpic', 'toilet cleaner'],
    // "साफ" is also a command word ("बिल साफ करो") and is taken out before names are read, hence "बाथरूम कराय…".
    uses: ['bathroom saaf', 'बाथरूम साफ', 'बाथरूम कराय', 'बाथरूम करण', 'टॉयलेट साफ', 'బాత్రూ కడ', 'బాత్రూం శుభ్ర', 'பாத்ரூம் கழுவ', 'பாத்ரூம் சுத்த', 'டாய்லெட்', 'கக்கூஸ்', 'संडास', 'शौचालय', 'বাথরুম পরিষ্কার', 'বাথরুম ধো', 'টয়লেট', 'পায়খানা', 'bathroom clean', 'toilet'],
  },
  {
    triggers: ['good knight', 'all out', 'mortein', 'mosquito'],
    uses: ['machhar$', 'machchhar$', 'मच्छर$', 'मच्छरों', 'దోమలు$', 'దోమల$', 'దోమలకు', 'கொசு$', 'கொசுவுக்கு', 'கொசுவர்த்தி', 'डास$', 'डासां', 'das palav', 'মশা$', 'মশার$', 'mosho$', 'mosquitoes', 'mosquito$'],
  },
  {
    triggers: ['battery', 'eveready', 'duracell'],
    uses: ['रिमोट', 'टॉर्च', 'రిమోట్', 'టార్చ్', 'ரிமோட்', 'டார்ச்', 'ரிமோட் செல்', 'டார்ச் செல்', 'रिमोट सेल', 'टॉर्च सेल', 'রিমোট', 'টর্চ', 'রিমোট সেল', 'টর্চ সেল', 'remote cell', 'torch cell'],
  },
  {
    triggers: ['bisleri', 'kinley', 'aquafina', 'mineral water'],
    uses: ['पीने पानी', 'తాగే నీళ్', 'మంచినీళ్', 'குடிக்க தண்ணி', 'குடிக்கிற தண்ணி', 'குடிக்க தண்ணீர்', 'குடிக்கிற தண்ணீர்', 'குடிநீர்', 'தண்ணி$', 'தண்ணீர்$', 'प्याय पाण', 'पिण्या पाण', 'पाणी$', 'पाण्याची', 'খাওয়ার জল', 'খাবার জল', 'জল$', 'জলের$', 'খাবার পানি', 'পানি$', 'পানির$', 'drinking water'],
  },
  {
    triggers: ['besan', 'gram flour'],
    uses: ['பஜ்ஜி', 'பக்கோடா', 'भजी', 'भज्यां', 'পকোড', 'বেগুনি$', 'পেঁয়াজি$', 'bhaji$'],
  },
  {
    triggers: ['parle'],
    uses: ['குழந்தை பிஸ்க', 'மலிவ பிஸ்க', 'मुलां बिस्कि', 'लहान मुलां बिस्कि', 'स्वस्त बिस्कि', 'বাচ্চা বিস্কু', 'সস্তা বিস্কু', 'పిల్లల బిస్కె', 'చవక బిస్కె'],
  },
];

/** "to make", "for doing", "to put", "something", "cheap": said around a use, they name nothing. */
const USE_VERBS = ['கழுவ', 'தேய்', 'துவை', 'துலக்', 'சுத்த', 'धुव', 'धुण', 'घास', 'కడిగ', 'కడగ', 'తోమ', 'ধোয', 'মাজা', 'পরিষ্কার',
  'போட', 'செய்', 'பண்ண', 'வைக்க', 'வராம', 'இருக்க', 'விரட்ட', 'ஏதாவது', 'மலிவான', 'करायच', 'करायला', 'करण्या', 'बनव', 'पळव', 'मार', 'काहीतरी', 'लावाय', 'स्वस्त',
  'বানা', 'করার', 'তৈরি', 'তাড', 'মারার', 'কিছু', 'সস্তা', 'చేయ', 'చేస', 'ఏదైనా', 'ఏదో', 'my$', 'your$', 'something$', 'cheap$', 'making$', 'make$', 'use$', 'small$'];

const nfc = (s: string) => s.normalize('NFC').toLowerCase();
const starts = (word: string, stem: string) => (stem.endsWith('$') ? word === stem.slice(0, -1) : word.startsWith(stem));

const ENTRIES = USES.map((e) => ({
  triggers: e.triggers.map((t) => t.split(' ').map(phoneticKey)),
  uses: e.uses.map((u): UseStems => nfc(u).split(' ')),
}));
const VERBS = USE_VERBS.map(nfc);
/** Only longer stems protect a word by themselves; a two-letter beginning would cover too much. */
const STEMS = [...new Set(ENTRIES.flatMap((e) => e.uses.flat()))].filter((s) => s.replace('$', '').length >= 3);

export const isUseVerb = (word: string) => VERBS.some((v) => starts(word, v));

/** A word about what goods are for ("केस", hair; "मशा"): the shopkeeper's own word, not a misheard command. */
export const isUseWord = (word: string) => STEMS.some((s) => starts(word, s)) || isUseVerb(word);

/** What this product is for, from the kinds its own names show it to be. */
export function productUses(product: Pick<Product, 'name' | 'names' | 'aliases'>): UseStems[] {
  const own = [product.name, ...Object.values(product.names), ...product.aliases].filter((x): x is string => Boolean(x));
  const words = new Set(own.flatMap((n) => n.toLowerCase().split(/[^\p{L}\p{M}]+/u)).filter(Boolean).map(phoneticKey));
  return ENTRIES.filter((e) => e.triggers.some((t) => t.every((w) => words.has(w)))).flatMap((e) => e.uses);
}

/** The products whose use is described most fully by these words, and the words that describe it. */
export function matchUses(words: string[], uses: { id: string; stems: UseStems }[]): { ids: string[]; words: Set<string> } | null {
  let most = 0;
  const found = new Map<string, { stems: number; words: Set<string> }>();
  for (const { id, stems } of uses) {
    const said = stems.map((s) => words.filter((w) => starts(w, s)));
    if (said.some((w) => !w.length)) continue;
    const f = found.get(id) ?? { stems: 0, words: new Set<string>() };
    f.stems = Math.max(f.stems, stems.length);
    said.flat().forEach((w) => f.words.add(w));
    found.set(id, f);
    most = Math.max(most, f.stems);
  }
  if (!most) return null;
  const best = [...found].filter(([, f]) => f.stems === most);
  return { ids: best.map(([id]) => id), words: new Set(best.flatMap(([, f]) => [...f.words])) };
}
