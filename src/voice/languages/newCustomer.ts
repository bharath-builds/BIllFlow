/**
 * "Naya customer banao", "kotta customer ni add chesko", "add a new customer", "Suresh naam ka
 * naya khata kholo": a request to open a new customer's khata, in any order and any of the six
 * languages, and the name in it, if one was said. When no name was said, the app asks for it, and
 * nameFromReply reads the answer ("uska naam Suresh hai", "పేరు రవి", "his name is Suresh").
 *
 * The verbs and filler words are removed from the name, so "naya customer banalo" never creates a
 * customer called "Banalo". Input is already normalized (lower case, no zero-width joiners).
 */

/** "new": naya, kotta, new, नया, కొత్త … */
const NEW_WORDS = new Set([
  'naya', 'naye', 'nayi', 'nya', 'nayaa', 'new', 'another', 'kotta', 'kotha', 'kottha', 'kothha', 'kottaga', 'kothaga', 'kotthaga',
  'नया', 'नये', 'नए', 'नई', 'నయా', 'కొత్త', 'కొత్తగా', 'కొత్తది', 'navin', 'navi', 'navya', 'नवीन', 'नवा', 'नवी', 'puthiya', 'pudhu', 'pudhiya', 'புதிய', 'புது',
  'notun', 'natun', 'নতুন',
]);

/** The customer (or their khata). Telugu and Hindi endings are allowed: కస్టమర్‌ను, customerni. */
const CUSTOMER_WORDS = ['customer', 'customers', 'costumer', 'kastamar', 'kustomer', 'grahak', 'graahak', 'grahok', 'ग्राहक', 'कस्टमर', 'कस्टमर्स', 'కస్టమర్', 'కష్టమర్', 'గ్రాహకుడు', 'వినియోగదారు', 'வாடிக்கையாளர்', 'கஸ்டமர்', 'গ্রাহক', 'খদ্দের', 'কাস্টমার', 'गिऱ्हाईक'];
const KHATA_WORDS = ['khata', 'khaata', 'khatha', 'khaatha', 'khate', 'khaate', 'khaata', 'account', 'खाता', 'खाते', 'ఖాతా', 'ఖాతాను', 'கணக்கு', 'খাতা', 'हिशोब'];

/** "add / make / open": the verb of the request. */
const ADD_VERBS = new Set([
  'add', 'adding', 'create', 'make', 'open', 'register', 'start', 'enter', 'save', 'put',
  'banao', 'banalo', 'banaa', 'bana', 'banana', 'banani', 'banado', 'banaiye', 'banaye', 'banaenge', 'banaa', 'banaalo', 'jodo', 'jod', 'jodna', 'jodni', 'jodiye', 'jodlo', 'jod', 'joddo', 'jodo', 'kholo', 'kholna', 'kholni', 'kholdo', 'kholiye', 'khol', 'kholo', 'likho', 'likhlo', 'likh', 'likhna', 'daalo',
  'बनाओ', 'बनालो', 'बना', 'बनाना', 'बनाइए', 'बनाएं', 'जोड़ो', 'जोड़', 'जोड़ना', 'जोड़िए', 'जोड़ लो', 'खोलो', 'खोलना', 'खोलिए', 'खोल', 'लिखो', 'लिख', 'ऐड',
  'chesko', 'chesuko', 'cheyyi', 'chey', 'cheyu', 'cheyandi', 'cheyyandi', 'chei', 'cherchu', 'cherchandi', 'cherchi', 'teruvu', 'teravandi', 'tericho', 'raasko', 'rasko', 'raayi', 'rayi',
  'చేసుకో', 'చేసుకోండి', 'చేయి', 'చెయ్యి', 'చేయండి', 'చెయ్యండి', 'చేర్చు', 'చేర్చండి', 'యాడ్', 'తెరువు', 'తెరవండి', 'రాసుకో', 'రాయి', 'నమోదు',
  'சேர்', 'சேர்க்கவும்', 'திற', 'கொடு', 'जोडा', 'उघडा', 'বানাও', 'যোগ', 'খোলো', 'যুক্ত',
  'pannu', 'pannunga', 'pannungo', 'pannungal', 'sei', 'seyyi', 'seiyungal', 'sethu', 'serthu', 'serkku', 'thira', 'kodu',
  'joda', 'jodaa', 'jodun', 'ughada', 'banva', 'banava', 'kara', 'kar',
  'jog', 'jug', 'khulo', 'khol', 'banao', 'koro', 'korun', 'kori', 'dao',
]);

/**
 * Without a "new" word, only these clearly mean "add a customer" ("customer add karo", "create a
 * customer"). Generic verbs (kar, banao, likho) need "naya / kotta / new" with them, so "customer ka
 * hisaab banao" is never read as a new customer.
 */
const STRICT_ADD = new Set([
  'add', 'adding', 'create', 'register', 'jodo', 'jod', 'jodna', 'jodni', 'jodiye', 'jodlo', 'joddo', 'जोड़ो', 'जोड़', 'जोड़ना', 'जोड़िए', 'ऐड',
  'cherchu', 'cherchandi', 'cherchi', 'చేర్చు', 'చేర్చండి', 'యాడ్', 'నమోదు', 'சேர்', 'சேர்க்கவும்', 'serthu', 'sethu', 'serkku', 'joda', 'jodaa', 'jodun', 'जोडा', 'jog', 'jug', 'যোগ', 'যুক্ত',
]);

/** Words that are never part of a name. */
const FILLER = new Set([
  'phone', 'fone', 'ph', 'mobile', 'number', 'no', 'nambar', 'nembar', 'num', 'na', 'फोन', 'नंबर', 'మొబైల్', 'ఫోన్', 'నంబర్',
  'a', 'an', 'the', 'one', 'please', 'plz', 'pls', 'kindly', 'i', 'we', 'want', 'wanna', 'need', 'would', 'like', 'to', 'can', 'you', 'could', 'should', 'let', 'lets', 'us', 'me', 'my', 'for', 'as', 'with', 'and', 'is', 'it', 'its', 'his', 'her', 'their', 'name', 'named', 'called', 'call', 'by', 'of', 'this', 'that', 'he', 'she', 'they', 'now', 'just', 'also', 'okay', 'ok', 'yes', 'yeah', 'sir', 'madam',
  'ek', 'ik', 'mujhe', 'humko', 'hume', 'hamein', 'karo', 'kar', 'karna', 'karni', 'karne', 'kardo', 'karde', 'karenge', 'kariye', 'kijiye', 'karein', 'do', 'de', 'dena', 'dijiye', 'diye', 'hai', 'hain', 'he', 'h', 'ho', 'tha', 'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'me', 'main', 'par', 'pe', 'naam', 'nam', 'uska', 'unka', 'iska', 'inka', 'mera', 'apna', 'aur', 'abhi', 'zara', 'jara', 'jaldi', 'ji', 'bhai', 'bhaiya', 'sahab', 'saab', 'wala', 'wale', 'chahiye', 'chaiye', 'lo', 'le', 'lena', 'rakho', 'rakh', 'haan', 'han', 'ha', 'theek', 'thik', 'accha', 'acha', 'achha', 'bas',
  'एक', 'मुझे', 'करो', 'कर', 'करना', 'करिए', 'कीजिए', 'दो', 'दे', 'दीजिए', 'है', 'हैं', 'का', 'की', 'के', 'को', 'से', 'में', 'नाम', 'उसका', 'उनका', 'इसका', 'और', 'अभी', 'जी', 'भाई', 'वाला', 'चाहिए', 'लो', 'हाँ', 'हां', 'ठीक',
  'ni', 'nu', 'ki', 'ku', 'ani', 'ane', 'anna', 'peru', 'perutho', 'perutoh', 'pēru', 'aayana', 'ayana', 'aame', 'ame', 'valla', 'vaalla', 'atani', 'okka', 'oka', 'oo', 'avunu', 'sare', 'ga', 'gaa', 'gaaru', 'garu', 'kavali', 'kaavali', 'mee', 'naa', 'naaku',
  'ని', 'ను', 'కి', 'కు', 'అని', 'అనే', 'పేరు', 'పేరుతో', 'ఆయన', 'ఆమె', 'వాళ్ళ', 'అతని', 'ఒక', 'ఒక్క', 'గా', 'గారు', 'కావాలి', 'అవును', 'సరే', 'నా', 'మా',
  'ஒரு', 'பெயர்', 'பேர்', 'என்று', 'नाव', 'एक', 'करा', 'একটা', 'একজন', 'নাম', 'করো', 'করুন',
]);

const isCustomerWord = (w: string) => CUSTOMER_WORDS.some((c) => w === c || (w.startsWith(c) && w.length - c.length <= 3));
const isKhataWord = (w: string) => KHATA_WORDS.some((c) => w === c || (w.startsWith(c) && w.length - c.length <= 3 && !/(lo|లో|mein)$/.test(w)));
/** "khatalo", "ఖాతాలో", "khate mein": inside an existing khata, which is a credit sale, not a new khata. */
const INSIDE = /(\b(mein|me|main|mai|में|lo|లో)\b|ఖాతాలో|khatalo|khaatalo)/;

/** "add mat karo", "don't add", "వద్దు": not a request. */
const NEGATION = new Set(['nahi', 'nahin', 'nai', 'mat', 'not', 'dont', 'never', 'नहीं', 'नही', 'मत', 'vaddu', 'oddu', 'cheyaku', 'cheyyaku', 'వద్దు', 'ఒద్దు', 'చేయకు', 'చెయ్యకు', 'வேண்டாம்', 'नको', 'না']);
/** A sentence about a bill or money is billing, not a new khata ("customer ka bill banao"). */
const BILL_WORDS = new Set(['hisaab', 'hisab', 'hisaabh', 'हिसाब', 'lekka', 'lekkalu', 'లెక్క', 'bill', 'बिल', 'బిల్లు', 'బిల్', 'பில்', 'বিল', 'payment', 'diye', 'diya', 'paid', 'baaki', 'baki', 'balance', 'बाकी', 'బాకీ']);

const words = (normalized: string) => normalized.split(/\s+/).filter((w) => w && w !== ',');

/** Anything left after the request words and filler, as a name; null when nothing is left. */
function leftoverName(ws: string[]): string | null {
  const left = ws.filter((w) => !/\d/.test(w) && !NEW_WORDS.has(w) && !ADD_VERBS.has(w) && !FILLER.has(w) && !isCustomerWord(w) && !isKhataWord(w));
  if (!left.length) return null;
  return left.join(' ');
}

export interface NewCustomerRequest {
  /** The name said with the request, or null (then the app asks for it). */
  name: string | null;
}

/**
 * Is this a request to add a new customer? "customer/grahak/కస్టమర్" with a "new" word or an
 * "add/make" verb; "khata" only with a "new" word or an "open" verb, and never "khate mein"
 * (that puts a bill on an existing khata).
 */
/** "add mat karo", "customer ka bill": never a new-customer request, whatever else the sentence has. */
export function notNewCustomer(normalized: string): boolean {
  return words(normalized).some((w) => NEGATION.has(w) || BILL_WORDS.has(w));
}

export function newCustomerRequest(normalized: string): NewCustomerRequest | null {
  const ws = words(normalized);
  if (notNewCustomer(normalized)) return null;
  const hasNew = ws.some((w) => NEW_WORDS.has(w));
  const hasVerb = ws.some((w) => STRICT_ADD.has(w));
  const hasCustomer = ws.some(isCustomerWord);
  const hasKhata = ws.some(isKhataWord);
  const opens = ws.some((w) => /^(open|khol|खोल|teru|తెరు|తెరవ|start)/.test(w));
  const isRequest = (hasCustomer && (hasNew || hasVerb)) || (hasKhata && (hasNew || opens) && !INSIDE.test(normalized));
  if (!isRequest) return null;
  // "Ramesh ke khate mein daal do" style sentences never reach here (no "new" word, "mein").
  // A request with a long tail ("naya customer jo kal aaya tha woh…") asks for the name instead of guessing.
  const name = leftoverName(ws);
  if (name && name.split(' ').length > 3) return { name: null };
  return { name };
}

/** The name in an answer to "what is the new customer's name?"; null if none is heard. */
export function nameFromReply(normalized: string): string | null {
  const name = leftoverName(words(normalized));
  if (!name || name.split(' ').length > 3) return null;
  return name;
}

/** Names are written as people write them: "suresh kumar" → "Suresh Kumar"; Indian scripts are kept as said. */
export function displayName(name: string): string {
  return name.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());
}
