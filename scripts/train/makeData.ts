import { buildMessages, type TurnContext } from '../../src/assistant/assist';
import type { CustomerCandidate, ProductCandidate } from '../../src/assistant/tools';
import { productKinds } from '../../src/domain/aliases';
import type { Lang, Unit } from '../../src/types';

/**
 * Synthetic training data for a LoRA on the planner (services/train).
 *
 * Every example is the app's real prompt (buildMessages) and a compact JSON
 * answer whose label is known by construction. GENERATED, not recorded: it
 * teaches the shape of the task (pick the product whose kind fits, use the bill
 * and the customer in focus, decline when nothing fits, answer briefly). It is
 * not a substitute for real shop data.
 *
 * Held-out hygiene: none of the target products of the held-out test set
 * (tests/fixtures/understanding/cases.test.json) appear here at all, and the
 * customer names differ from both benchmark sets.
 */

type P = { key: string; name: string; unit: Unit; rate: number; uses: Partial<Record<Lang, string[]>> };

// Training products: the dev-set kinds plus kinds that are in neither benchmark set.
const PRODUCTS: P[] = [
  { key: 'surf', name: 'Surf Excel', unit: 'packet', rate: 120, uses: { hi: ['kapde dhulne ka powder', 'kapdon wala sarf'], en: ['for doing the laundry', 'to wash my clothes'], te: ['బట్టల సబ్బు పొడి'], ta: ['துணி சோப்பு பவுடர்'], mr: ['कपड्यांची पावडर'], bn: ['কাপড় কাচার গুঁড়ো'] } },
  { key: 'ariel', name: 'Ariel', unit: 'packet', rate: 140, uses: { hi: ['washing machine wala powder'], en: ['powder for the washing machine'], te: ['వాషింగ్ మెషిన్ పౌడర్'], ta: ['வாஷிங் மெஷின் பவுடர்'], mr: ['वॉशिंग मशीनची पावडर'], bn: ['ওয়াশিং মেশিনের পাউডার'] } },
  { key: 'vim', name: 'Vim Bar', unit: 'piece', rate: 20, uses: { hi: ['bartan dhone wala sabun', 'thali saaf karne ki tikki'], en: ['to scrub the utensils', 'for washing vessels'], te: ['పాత్రలు కడిగే సబ్బు'], ta: ['பாத்திரம் கழுவுற சோப்பு'], mr: ['भांडी धुवायचा साबण'], bn: ['বাসন ধোয়ার সাবান'] } },
  { key: 'colgate', name: 'Colgate Toothpaste', unit: 'piece', rate: 55, uses: { hi: ['daant manjne wala paste', 'subah brush karne ka paste'], en: ['paste for my teeth'], te: ['పళ్ళ పేస్ట్'], ta: ['பல் பேஸ்ட்'], mr: ['दातांची पेस्ट'], bn: ['দাঁতের মাজন'] } },
  { key: 'mosquito', name: 'Good Knight Refill', unit: 'piece', rate: 85, uses: { hi: ['machhar wali machine ka liquid', 'raat ko machhar se bachne wala'], en: ['to keep mosquitoes away at night'], te: ['దోమల మందు'], ta: ['கொசு மருந்து'], mr: ['डासांचं औषध'], bn: ['মশার রিফিল'] } },
  { key: 'agarbatti', name: 'Agarbatti', unit: 'packet', rate: 30, uses: { hi: ['bhagwan ke aage jalane wali', 'puja ki dhoop'], en: ['for the puja', 'sticks to light in front of god'], te: ['దేవుడి దగ్గర వెలిగించేవి'], ta: ['பூஜைக்கு வத்தி'], mr: ['देवाजवळ लावायच्या काड्या'], bn: ['ঠাকুরের সামনে জ্বালানোর কাঠি'] } },
  { key: 'coconut_oil', name: 'Parachute Coconut Oil', unit: 'piece', rate: 90, uses: { hi: ['sir mein dalne ka tel'], en: ['oil for my hair'], te: ['జుట్టుకు నూనె'], ta: ['முடிக்கு எண்ணெய்'], mr: ['डोक्याला लावायचं तेल'], bn: ['মাথায় দেওয়ার তেল'] } },
  { key: 'parleg', name: 'Parle-G', unit: 'packet', rate: 10, uses: { hi: ['das rupaye wala biscuit', 'chai ke saath ka sasta biscuit'], en: ['the ten rupee biscuit'], te: ['పది రూపాయల బిస్కెట్'], ta: ['பத்து ரூபா பிஸ்கட்'], mr: ['दहा रुपयांचं बिस्किट'], bn: ['দশ টাকার বিস্কুট'] } },
  { key: 'dettol', name: 'Dettol Handwash', unit: 'piece', rate: 99, uses: { hi: ['haath dhone ka liquid'], en: ['liquid soap for hands'], te: ['చేతులు కడుక్కునే లిక్విడ్'], ta: ['கை கழுவுற லிக்விட்'], mr: ['हात धुवायचं लिक्विड'], bn: ['হাত ধোয়ার লিকুইড'] } },
  { key: 'maggi', name: 'Maggi Noodles', unit: 'packet', rate: 14, uses: { hi: ['do minute wale noodles'], en: ['instant noodles for the kids'], te: ['రెండు నిమిషాల నూడుల్స్'], ta: ['ரெண்டு நிமிஷ நூடுல்ஸ்'], mr: ['दोन मिनिटांचे नूडल्स'], bn: ['দু মিনিটের নুডলস'] } },
  { key: 'jam', name: 'Kissan Jam', unit: 'piece', rate: 110, uses: { hi: ['bread pe lagane wala meetha'], en: ['something sweet to spread on bread'], te: ['బ్రెడ్ మీద రాసే జామ్'], ta: ['பிரெட்டுல தடவுற ஜாம்'], mr: ['ब्रेडला लावायचा जॅम'], bn: ['পাউরুটিতে মাখানোর জ্যাম'] } },
  { key: 'ketchup', name: 'Maggi Tomato Ketchup', unit: 'piece', rate: 120, uses: { hi: ['samose ke saath wali laal chutney'], en: ['red sauce for samosas'], te: ['టమాటా సాస్'], ta: ['தக்காளி சாஸ்'], mr: ['टोमॅटो सॉस'], bn: ['টমেটো সস'] } },
  { key: 'honey', name: 'Dabur Honey', unit: 'piece', rate: 199, uses: { hi: ['madhumakhi wala shahad'], en: ['honey for my tea'], te: ['తేనె సీసా'], ta: ['தேன் பாட்டில்'], mr: ['मधाची बाटली'], bn: ['মধুর শিশি'] } },
  { key: 'oats', name: 'Quaker Oats', unit: 'packet', rate: 180, uses: { hi: ['subah nashte ke oats'], en: ['oats for breakfast'], te: ['టిఫిన్ కి ఓట్స్'], ta: ['காலை டிபனுக்கு ஓட்ஸ்'], mr: ['नाश्त्याचे ओट्स'], bn: ['জলখাবারের ওটস'] } },
  { key: 'bournvita', name: 'Bournvita', unit: 'piece', rate: 230, uses: { hi: ['bachon ke doodh mein dalne wala chocolate powder'], en: ['chocolate powder for the kids milk'], te: ['పిల్లల పాలలో కలిపే పొడి'], ta: ['குழந்தை பால்ல கலக்குற பவுடர்'], mr: ['मुलांच्या दुधात घालायची पावडर'], bn: ['বাচ্চাদের দুধে মেশানোর পাউডার'] } },
  { key: 'dairymilk', name: 'Cadbury Dairy Milk', unit: 'piece', rate: 40, uses: { hi: ['ek chocolate bacche ke liye'], en: ['a chocolate bar'], te: ['చాక్లెట్ ఒకటి'], ta: ['சாக்லேட் ஒன்னு'], mr: ['चॉकलेट एक'], bn: ['একটা চকলেট'] } },
  { key: 'talc', name: 'Ponds Powder', unit: 'piece', rate: 95, uses: { hi: ['nahane ke baad lagane wala powder'], en: ['powder to put on after a bath'], te: ['స్నానం తర్వాత రాసుకునే పౌడర్'], ta: ['குளிச்சதுக்கு அப்புறம் போடுற பவுடர்'], mr: ['अंघोळीनंतर लावायची पावडर'], bn: ['স্নানের পর মাখার পাউডার'] } },
  { key: 'razor', name: 'Gillette Razor', unit: 'piece', rate: 60, uses: { hi: ['dadhi banane wala'], en: ['something to shave with'], te: ['గడ్డం గీసుకునేది'], ta: ['ஷேவ் பண்றது'], mr: ['दाढी करायचं'], bn: ['দাড়ি কামানোর'] } },
  { key: 'vicks', name: 'Vicks VapoRub', unit: 'piece', rate: 45, uses: { hi: ['zukaam mein lagane wala'], en: ['balm for a cold'], te: ['జలుబుకి రాసేది'], ta: ['சளிக்கு தடவுறது'], mr: ['सर्दीला लावायचं'], bn: ['সর্দিতে মাখার'] } },
  { key: 'comfort', name: 'Comfort Fabric Conditioner', unit: 'piece', rate: 220, uses: { hi: ['kapde mulayam karne wala'], en: ['to make clothes soft'], te: ['బట్టలు మెత్తగా చేసేది'], ta: ['துணி மிருதுவாக்குறது'], mr: ['कपडे मऊ करायचं'], bn: ['জামাকাপড় নরম করার'] } },
  { key: 'tea', name: 'Red Label Tea', unit: 'packet', rate: 130, uses: { hi: ['chai banane ki patti'], en: ['tea leaves'], te: ['టీ పొడి'], ta: ['டீ தூள்'], mr: ['चहा पावडर'], bn: ['চা পাতা'] } },
  { key: 'sugar', name: 'Sugar', unit: 'kg', rate: 45, uses: { hi: ['cheeni'], en: ['sugar'], te: ['చక్కెర'], ta: ['சர்க்கரை'], mr: ['साखर'], bn: ['চিনি'] } },
  { key: 'rice', name: 'Sona Masoori Rice', unit: 'kg', rate: 60, uses: { hi: ['roz ka chawal'], en: ['everyday rice'], te: ['రోజూ వండే బియ్యం'], ta: ['தினமும் சமைக்கிற அரிசி'], mr: ['रोजचा तांदूळ'], bn: ['রোজকার চাল'] } },
  { key: 'potato', name: 'Aloo', unit: 'kg', rate: 30, uses: { hi: ['aloo'], en: ['potatoes'], te: ['ఆలుగడ్డ'], ta: ['உருளைக்கிழங்கு'], mr: ['बटाटे'], bn: ['আলু'] } },
  { key: 'milk', name: 'Amul Milk', unit: 'packet', rate: 30, uses: { hi: ['doodh ki thaili'], en: ['a milk packet'], te: ['పాల ప్యాకెట్'], ta: ['பால் பாக்கெட்'], mr: ['दुधाची पिशवी'], bn: ['দুধের প্যাকেট'] } },
  { key: 'atta', name: 'Aashirvaad Atta', unit: 'kg', rate: 50, uses: { hi: ['roti ka aata'], en: ['wheat flour for rotis'], te: ['చపాతీ పిండి'], ta: ['சப்பாத்தி மாவு'], mr: ['पोळीचं पीठ'], bn: ['রুটির আটা'] } },
];

const NAMES = ['Rajesh', 'Kavita', 'Salim', 'Meena', 'Arjun', 'Fatima', 'Suresh', 'Deepa', 'Anil', 'Rekha', 'Gopal', 'Nasreen'];

const WRAP: Record<Lang, string[]> = {
  hi: ['{u} dena', '{u} chahiye', '{q} {u} de do', 'bhaiya {u} hai? {q} dena'],
  en: ['something {u}', 'I need something {u}', 'give me {q} {u}', 'do you have something {u}'],
  te: ['{u} ఇవ్వండి', '{q} {u} కావాలి', '{u} ఉందా'],
  ta: ['{u} குடுங்க', '{q} {u} வேணும்', '{u} இருக்கா'],
  mr: ['{u} द्या', '{q} {u} पाहिजे', '{u} आहे का'],
  bn: ['{u} দিন', '{q} {u} লাগবে', '{u} আছে'],
};
const QTY: Record<Lang, [string, number][]> = {
  hi: [['ek', 1], ['do', 2], ['teen', 3]],
  en: [['one', 1], ['two', 2], ['three', 3]],
  te: [['ఒక', 1], ['రెండు', 2], ['మూడు', 3]],
  ta: [['ஒரு', 1], ['ரெண்டு', 2], ['மூணு', 3]],
  mr: [['एक', 1], ['दोन', 2], ['तीन', 3]],
  bn: [['একটা', 1], ['দুটো', 2], ['তিনটে', 3]],
};
const SAME: Record<Lang, [string, number | null][]> = {
  hi: [['wahi ek aur', 1], ['same wala do aur', 2], ['usi ka ek aur dena', 1]],
  en: [['same again', null], ['one more of that', 1], ['two more of the same', 2]],
  te: [['అదే ఇంకొకటి', null], ['అదే రెండు', 2]],
  ta: [['அதே இன்னும் ஒன்னு', 1], ['அதே ரெண்டு', 2]],
  mr: [['तेच अजून एक', 1], ['तेच दोन', 2]],
  bn: [['ওটাই আর একটা', 1], ['ওটাই দুটো', 2]],
};
const CREDIT: Record<Lang, string[]> = {
  hi: ['yeh sab unke khate mein likh do', 'unke naam pe chadha do', 'inka udhaar mein daal do'],
  en: ['put all this on their account', 'add it to his tab', 'write it in her khata'],
  te: ['ఇది ఆయన ఖాతాలో రాయండి', 'ఆమె పేరు మీద రాసుకోండి'],
  ta: ['இதை அவங்க கணக்குல எழுதுங்க', 'அவரு பேர்ல போடுங்க'],
  mr: ['हे त्यांच्या खात्यावर लिहा', 'यांच्या नावावर टाका'],
  bn: ['এটা ওনার খাতায় তুলে দিন', 'ওর নামে লিখে রাখুন'],
};
const BAL: Record<Lang, string[]> = {
  hi: ['{n} ka kitna baaki hai', '{n} ka hisaab batao'],
  en: ['how much does {n} owe', "what's {n}'s balance"],
  te: ['{n} బాకీ ఎంత'],
  ta: ['{n} எவ்வளவு பாக்கி'],
  mr: ['{n} ची बाकी किती'],
  bn: ['{n} এর কত বাকি'],
};
const PAY: Record<Lang, [string, number][]> = {
  hi: [['{n} ne do sau diye', 200], ['{n} ne paanch sau jama kiye', 500]],
  en: [['{n} paid 300', 300], ['{n} gave me 250 rupees', 250]],
  te: [['{n} రెండు వందలు ఇచ్చారు', 200]],
  ta: [['{n} இருநூறு குடுத்தாங்க', 200]],
  mr: [['{n} ने दोनशे दिले', 200]],
  bn: [['{n} দুশো টাকা দিয়েছে', 200]],
};
const NONE: Record<Lang, string[]> = {
  hi: ['aaj barish hogi kya', 'kal kitne baje aaoge', 'theek hai bhaiya', 'aapka beta kaisa hai', 'TV pe kya aa raha hai'],
  en: ['how was your day', 'is it going to rain', 'thanks, see you tomorrow', 'who won the match', 'my phone battery died'],
  te: ['ఈరోజు వర్షం పడుతుందా', 'రేపు కలుద్దాం', 'బాగున్నారా'],
  ta: ['இன்னைக்கு மழை வருமா', 'நாளைக்கு பார்ப்போம்', 'எப்படி இருக்கீங்க'],
  mr: ['आज पाऊस पडेल का', 'उद्या भेटू', 'कसे आहात'],
  bn: ['আজ বৃষ্টি হবে নাকি', 'কাল দেখা হবে', 'কেমন আছেন'],
};
const AND: Record<Lang, string> = { hi: 'aur', en: 'and', te: 'మరియు', ta: 'அப்புறம்', mr: 'आणि', bn: 'আর' };
const LANGS: Lang[] = ['hi', 'en', 'te', 'ta', 'mr', 'bn'];

/** Small deterministic PRNG so the data set is reproducible. */
function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  return { next, pick: <T>(a: T[]): T => a[Math.floor(next() * a.length)], shuffle: <T>(a: T[]): T[] => a.map((x) => [next(), x] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]) };
}

export interface Example {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  kind: string;
}

export function makeExamples(n: number, seed: number): Example[] {
  const r = rng(seed);
  const out: Example[] = [];
  const idStyle = (p: P, i: number) => (r.next() < 0.5 ? `p_${p.key}` : `prod_${(i * 7919 + seed).toString(36).slice(-5)}`);
  for (let k = 0; k < n; k++) {
    const lang = r.pick(LANGS);
    // A small catalogue view: what retrieval would offer, in random order.
    const pool = r.shuffle(PRODUCTS).slice(0, 6 + Math.floor(r.next() * 3));
    const ids = new Map(pool.map((p, i) => [p.key, idStyle(p, i + k)]));
    const cand = (p: P): ProductCandidate => {
      const kinds = productKinds({ name: p.name, names: {}, aliases: [] }).filter((x) => x.toLowerCase() !== p.name.toLowerCase());
      return { id: ids.get(p.key)!, name: p.name, pricePaise: p.rate * 100, unit: p.unit, stockMilli: null, ...(kinds.length ? { kind: kinds.join('; ') } : {}) };
    };
    const names = r.shuffle(NAMES).slice(0, 2);
    const customers: CustomerCandidate[] = names.map((nm) => ({ id: `cust_${nm.toLowerCase()}`, name: nm, balancePaise: 10_000 }));
    const ctx: TurnContext = { bill: [], focusCustomer: null };
    let text: string;
    let answer: unknown;
    let offered = pool;
    let custOffered: CustomerCandidate[] = [];
    const roll = r.next();
    const usesOf = (p: P) => p.uses[lang] ?? [];
    const withUse = pool.filter((p) => usesOf(p).length);
    if (roll < 0.42 && withUse.length) {
      // Describe one product by its use, sometimes with a quantity.
      const p = r.pick(withUse);
      const [qw, qn] = r.pick(QTY[lang]);
      const wrap = r.pick(WRAP[lang]);
      text = wrap.replace('{u}', r.pick(usesOf(p))).replace('{q}', qw);
      const item: Record<string, unknown> = { productId: ids.get(p.key) };
      if (wrap.includes('{q}')) item.qty = qn;
      answer = { action: 'add_items', items: [item] };
      out.push({ messages: msgs(text, offered.map(cand), custOffered, ctx), kind: 'describe' });
      out[out.length - 1].messages.push({ role: 'assistant', content: JSON.stringify(answer) });
      continue;
    }
    if (roll < 0.52 && withUse.length >= 2) {
      // Two products by use in one sentence.
      const [a, b] = r.shuffle(withUse).slice(0, 2);
      text = `${r.pick(usesOf(a))} ${AND[lang]} ${r.pick(usesOf(b))}`;
      answer = { action: 'add_items', items: [{ productId: ids.get(a.key) }, { productId: ids.get(b.key) }] };
    } else if (roll < 0.62 && withUse.length) {
      // The product described is NOT offered: decline.
      const p = r.pick(withUse);
      offered = pool.filter((x) => x !== p && !sameKind(x, p));
      text = r.pick(WRAP[lang]).replace('{u}', r.pick(usesOf(p))).replace('{q}', QTY[lang][0][0]);
      answer = { action: 'none' };
    } else if (roll < 0.72) {
      // "Same again": the product on the bill.
      const p = r.pick(pool);
      ctx.bill = [{ productId: ids.get(p.key)!, name: p.name, qty: 1, unit: p.unit }];
      const [t, q] = r.pick(SAME[lang]);
      text = t;
      answer = { action: 'add_items', items: [q === null ? { productId: ids.get(p.key) } : { productId: ids.get(p.key), qty: q }] };
    } else if (roll < 0.8) {
      // A pronoun for the customer in focus: put the bill on their account.
      const p = r.pick(pool);
      ctx.bill = [{ productId: ids.get(p.key)!, name: p.name, qty: 1, unit: p.unit }];
      ctx.focusCustomer = customers[0];
      custOffered = [customers[0]];
      text = r.pick(CREDIT[lang]);
      answer = { action: 'credit_bill', customerId: customers[0].id };
    } else if (roll < 0.86) {
      const c = customers[0];
      custOffered = customers;
      text = r.pick(BAL[lang]).replace('{n}', c.name);
      answer = { action: 'check_balance', customerId: c.id };
    } else if (roll < 0.91) {
      const c = customers[1];
      custOffered = customers;
      const [t, amt] = r.pick(PAY[lang]);
      text = t.replace('{n}', c.name);
      answer = { action: 'record_payment', customerId: c.id, amount: amt };
    } else {
      text = r.pick(NONE[lang]);
      answer = { action: 'none' };
    }
    const m = msgs(text, offered.map(cand), custOffered, ctx);
    m.push({ role: 'assistant', content: JSON.stringify(answer) });
    out.push({ messages: m, kind: (answer as { action: string }).action });
  }
  return out;
}

function sameKind(a: P, b: P): boolean {
  const ka = productKinds({ name: a.name, names: {}, aliases: [] });
  const kb = productKinds({ name: b.name, names: {}, aliases: [] });
  return ka.some((k) => kb.includes(k));
}

function msgs(text: string, products: ProductCandidate[], customers: CustomerCandidate[], ctx: TurnContext): Example['messages'] {
  return buildMessages(text, products, customers, [], ctx).map((m) => ({ role: m.role, content: m.content }));
}

export const TRAINING_PRODUCT_NAMES = PRODUCTS.map((p) => p.name);
