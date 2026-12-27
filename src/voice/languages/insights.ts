import type { InsightKind } from '../../types';
import { saysAny } from './conversation';

/**
 * Questions about the shop that are answered from the books and change nothing:
 * the rate of a product, who owes the most, what sells the most, and stock.
 *
 * These phrases live here, not in the language packs' keyword groups, on purpose:
 * every word of a keyword phrase becomes a parser stop word, and words like
 * "stock", "most" or "kitne" must stay usable inside product names and
 * quantities. Hindi, English and Telugu are covered; matching is on normalised
 * text (lower case, NFC), whole words only.
 */

/** "who owes me the most", "sabse zyada udhaar kiska", "ఎవరు ఎక్కువ బాకీ". */
const TOP_DEBTORS = [
  'who owes', 'whos owes', 'owes the most', 'owe the most', 'owes me the most', 'biggest due', 'biggest dues', 'highest due', 'highest dues', 'top debtors',
  'most credit', 'most udhaar', 'who has the most', 'dues list', 'list of dues', 'credit list', 'udhaar list', 'udhar list', 'baaki list', 'who all owe',
  'sabse zyada udhaar', 'sabse jyada udhaar', 'sabse zyada udhar', 'sabse jyada udhar', 'sabse zyada baaki', 'sabse jyada baaki', 'sabse zyada baki', 'sabse jyada baki',
  'kiska sabse zyada', 'kiska sabse jyada', 'kis kis ka baaki', 'kis kis ka udhaar', 'kaun kaun udhaar', 'kisne sabse zyada udhaar',
  'सबसे ज़्यादा उधार', 'सबसे ज्यादा उधार', 'सबसे ज़्यादा बाकी', 'सबसे ज्यादा बाकी', 'किसका सबसे ज़्यादा', 'किसका सबसे ज्यादा', 'किस किस का बाकी', 'किस किस का उधार',
  'ఎవరు ఎక్కువ బాకీ', 'ఎక్కువ బాకీ ఎవరు', 'ఎక్కువ బాకీ', 'ఎవరెవరు బాకీ', 'evaru ekkuva baaki', 'ekkuva baaki',
];

/** "which product sells the most", "sabse zyada kya bikta hai". */
const TOP_PRODUCTS = [
  'sells the most', 'sold the most', 'sell the most', 'selling the most', 'best selling', 'best seller', 'best sellers', 'top selling', 'top seller', 'top sellers',
  'top products', 'top items', 'most sold', 'most selling', 'fast moving', 'most popular', 'popular items', 'popular products',
  'sabse zyada bika', 'sabse jyada bika', 'sabse zyada bikta', 'sabse jyada bikta', 'sabse zyada bikti', 'sabse jyada bikti', 'sabse zyada kya bikta', 'sabse jyada kya bikta', 'sabse zyada kya bika', 'sabse jyada kya bika', 'kya sabse zyada bikta', 'kya sabse jyada bikta', 'kya zyada bikta',
  'sabse zyada bikne wala', 'sabse jyada bikne wala', 'sabse zyada kya bikti', 'sabse jyada kya bikti',
  'सबसे ज़्यादा बिका', 'सबसे ज्यादा बिका', 'सबसे ज़्यादा बिकता', 'सबसे ज्यादा बिकता', 'सबसे ज़्यादा क्या बिक', 'सबसे ज्यादा क्या बिक', 'क्या सबसे ज़्यादा बिक', 'क्या सबसे ज्यादा बिक',
  'ఎక్కువగా అమ్ముడు', 'ఎక్కువ అమ్ముడు', 'ఎక్కువగా అమ్మిన', 'ఎక్కువ అమ్మిన', 'ekkuva ammudu', 'ekkuvaga ammudu',
  'zyada bikta', 'jyada bikta', 'zyada bikti', 'jyada bikti', 'zyada bika', 'jyada bika', 'zyada bikte', 'jyada bikte', 'zyada bikne', 'jyada bikne',
  'ज़्यादा बिक', 'ज्यादा बिक', 'what sells', 'which item sells', 'which product sells', 'sells more', 'sells best',
  'அதிகம் விற்', 'அதிகமா விற்', 'जास्त विक', 'सर्वात जास्त विक', 'বেশি বিক্রি', 'সবচেয়ে বেশি বিক',
];

/** "low stock", "kya khatam ho raha hai". */
const LOW_STOCK = [
  'low stock', 'stock low', 'out of stock', 'running low', 'running out', 'what to reorder', 'reorder', 'what should i order', 'what to order', 'stock alert',
  'stock kam', 'kam stock', 'maal kam', 'kya khatam', 'khatam ho raha', 'khatam hone wala', 'stock khatam',
  'स्टॉक कम', 'कम स्टॉक', 'माल कम', 'क्या खत्म', 'खत्म हो रहा', 'ख़त्म हो रहा', 'स्टॉक खत्म',
  'స్టాక్ తక్కువ', 'తక్కువ స్టాక్', 'స్టాక్ అయిపోతుంది', 'stock takkuva',
];

/** "stock of rice", "chawal kitna bacha hai": one product's stock (needs the product named). */
const STOCK_OF = [
  'stock', 'in stock', 'how much left', 'how many left', 'how much is left', 'how many are left', 'how much do we have', 'how many do we have',
  'kitna bacha', 'kitne bache', 'kitni bachi', 'kitna pada', 'kitna hai stock', 'स्टॉक', 'कितना बचा', 'कितने बचे', 'कितनी बची',
  'స్టాక్', 'ఎంత మిగిలింది', 'ఎన్ని మిగిలాయి', 'entha migilindi',
];

/** "price of rice", "doodh ka rate kya hai", "బియ్యం ధర ఎంత": the rate of one named product. */
const PRICE_ASK = [
  'price', 'rate', 'cost', 'costs', 'how much is', 'how much are', 'how much for', 'how much does', 'how much do', 'what does',
  'kitne ka', 'kitne ki', 'kitne ke', 'kitne mein', 'kitne me', 'kya rate', 'rate kya', 'kya bhav', 'bhav kya', 'bhaav kya', 'kya daam', 'daam kya', 'kitna rate', 'kya bhaav',
  'कितने का', 'कितने की', 'कितने के', 'कितने में', 'रेट क्या', 'क्या रेट', 'भाव क्या', 'क्या भाव', 'दाम क्या', 'क्या दाम',
  'ధర ఎంత', 'రేటు ఎంత', 'రేట్ ఎంత', 'ధర', 'రేటు', 'dhara entha', 'rate entha', 'rate enta',
  'விலை', 'என்ன விலை', 'vilai', 'enna vilai', 'எவ்வளவு விலை',
  'भाव', 'किंमत', 'दर काय', 'काय दर', 'काय भाव', 'kimmat', 'bhav kay',
  'দাম', 'দাম কত', 'কত দাম', 'dam koto', 'koto dam',
  // "how many rupees": a currency word with no number is a question, not a price.
  'kitne rupaye', 'kitne rupay', 'kitne paise', 'कितने रुपये', 'कितने पैसे', 'how many rupees', 'किती रुपये', 'किती पैसे', 'kiti rupaye',
  'কত টাকা', 'koto taka', 'எத்தனை ரூபாய்', 'எவ்வளவு ரூபாய்', 'ఎన్ని రూపాయలు', 'enni rupayalu',
  // "per kilo, how much?": the way a price is usually asked at a counter.
  'kilo kitna', 'kilo kitne', 'kilo ka kitna', 'किलो कितना', 'किलो कितने', 'किलो का कितना',
  'కిలో ఎంత', 'కేజీ ఎంత', 'లీటర్ ఎంత', 'ప్యాకెట్ ఎంత', 'ఎంతకి', 'ఎంత అవుతుంది', 'kilo entha', 'kilo enta', 'enthaki', 'entha avutundi',
  'கிலோ எவ்வளவு', 'kilo evvalavu', 'கிலோ என்ன', 'कितीला', 'kitila', 'किलो किती', 'kilo kiti', 'কেজি কত', 'kg koto', 'kilo koto', 'কত করে', 'koto kore',
];

/** "ghee hai na?", "do you have eggs", "బెల్లం ఉందా": is it available. A question only when no quantity is said. */
const AVAILABLE = [
  'hai kya', 'hai na', 'hai ki nahi', 'milega', 'milegi', 'milenge', 'mil jayega', 'available', 'do you have', 'have you got', 'you have', 'is there',
  'है क्या', 'है ना', 'है कि नहीं', 'मिलेगा', 'मिलेगी', 'मिलेंगे',
  'ఉందా', 'ఉన్నాయా', 'దొరుకుతుందా', 'undha', 'unda', 'unnaya', 'dorukutunda',
  'இருக்கா', 'இருக்கிறதா', 'கிடைக்குமா', 'irukka', 'kidaikkuma', 'आहे का', 'मिळेल का', 'ahe ka', 'milel ka', 'আছে কি', 'আছে নাকি', 'পাওয়া যাবে', 'ache ki', 'ache naki',
];
export const asksAvailable = (normalized: string) => saysAny(normalized, AVAILABLE);

/**
 * "ఎవరి బాకీ ఎక్కువ", "అందరికన్నా బాకీ ఎవరిది ఎక్కువ ఉంది", "kiska baaki zyada hai", "whose dues are highest":
 * a "who/whose" word and a dues word anywhere in the sentence, with a "most/more" word or "all" ("kis kis ka").
 * Word order differs by language, so this is checked by word, not by phrase.
 */
const WHO = new Set([
  'who', 'whose', 'kaun', 'kiska', 'kiski', 'kiske', 'kisne', 'kis', 'कौन', 'किसका', 'किसकी', 'किसके', 'किसने', 'किस',
  'evaru', 'evari', 'evaridi', 'evariki', 'ఎవరు', 'ఎవరి', 'ఎవరిది', 'ఎవరికి', 'ఎవరెవరు', 'ఎవరెవరి',
  'yaar', 'yaaroda', 'yaarukku', 'யார்', 'யாரோட', 'யாருக்கு', 'யாருடைய',
  'kon', 'konachi', 'konache', 'konacha', 'कोण', 'कोणाची', 'कोणाचे', 'कोणाचा', 'कोणाकडे',
  'kar', 'kara', 'কার', 'কে', 'কারা', 'কাদের',
]);
const DUES = new Set([
  'baaki', 'baki', 'udhaar', 'udhar', 'owe', 'owes', 'owed', 'due', 'dues', 'credit', 'balance', 'बाकी', 'बकाया', 'उधार', 'उधारी',
  'బాకీ', 'అప్పు', 'baakee', 'appu', 'பாக்கி', 'கடன்', 'baakki', 'kadan', 'বাকি', 'ধার', 'dhar',
]);
const MOST = new Set([
  'most', 'more', 'highest', 'biggest', 'maximum', 'max', 'top', 'zyada', 'jyada', 'jada', 'sabse', 'ज़्यादा', 'ज्यादा', 'सबसे',
  'ekkuva', 'ఎక్కువ', 'ఎక్కువగా', 'అందరికన్నా', 'అందరికంటే', 'adhigam', 'அதிகம்', 'அதிக', 'jast', 'जास्त', 'सर्वात', 'beshi', 'বেশি', 'সবচেয়ে', 'সবথেকে',
]);
const ALL = new Set(['all', 'kis kis', 'sab', 'sabka', 'सब', 'అందరి', 'అందరూ', 'எல்லாரும்', 'सगळे', 'সবার']);

function asksTopDebtors(normalized: string): boolean {
  const words = normalized.split(/\s+/).filter(Boolean);
  const has = (set: Set<string>) => words.some((w) => set.has(w));
  const repeatedWho = words.some((w, i) => WHO.has(w) && words[i + 1] === w); // "kis kis ka", "ఎవరెవరు"
  return has(WHO) && has(DUES) && (has(MOST) || has(ALL) || repeatedWho || words.some((w) => w === 'ఎవరెవరు' || w === 'ఎవరెవరి'));
}

/** A question about the books that needs no product: who owes most, best sellers, low stock. */
export function generalInsight(normalized: string): InsightKind | null {
  if (saysAny(normalized, TOP_DEBTORS) || asksTopDebtors(normalized)) return 'top_debtors';
  if (saysAny(normalized, TOP_PRODUCTS)) return 'top_products';
  if (saysAny(normalized, LOW_STOCK)) return 'low_stock';
  return null;
}

export const asksStock = (normalized: string) => saysAny(normalized, STOCK_OF);
export const asksPrice = (normalized: string) => saysAny(normalized, PRICE_ASK);

const HOW_MUCH = new Set([
  'how', 'what', 'whats', 'kitna', 'kitne', 'kitni', 'kya', 'कितना', 'कितने', 'कितनी', 'क्या', 'entha', 'enta', 'enthaki', 'ఎంత', 'ఎంతకి', 'ఎన్ని',
  'evvalavu', 'enna', 'எவ்வளவு', 'என்ன', 'எத்தனை', 'kiti', 'kay', 'किती', 'काय', 'कितीला', 'koto', 'কত',
]);
/** A price word and a question word: "పంచదార ధర ఎంత". Not "cheap price biscuits", which asks for a product. */
export const asksHowMuch = (normalized: string) => asksPrice(normalized) && normalized.split(/\s+/).some((w) => HOW_MUCH.has(w));

/** "kitna", "किती", "কত": an amount is being asked for. */
const AMOUNT_ASKED = new Set(['kitna', 'kitni', 'कितना', 'कितनी', 'entha', 'enta', 'ఎంత', 'evvalavu', 'evlo', 'எவ்வளவு', 'எவ்ளோ', 'kiti', 'किती', 'koto', 'কত']);
export const saysHowMuch = (normalized: string) => / how much /.test(` ${normalized} `) || normalized.split(/\s+/).some((w) => AMOUNT_ASKED.has(w));

/** "bill dikhao", "kya kya liya", "read the bill": say every line, then the total. */
const READ_BILL = [
  'bill dikhao', 'bill dikha', 'bill padho', 'bill batao', 'bill sunao', 'kya kya liya', 'kya kya hai', 'kya kya hua', 'kya kya likha',
  'बिल दिखाओ', 'बिल पढ़ो', 'बिल बताओ', 'क्या क्या लिया', 'क्या क्या है',
  'show the bill', 'show bill', 'read the bill', 'read bill', 'whats on the bill', 'what is on the bill', 'what all', 'list the items',
  'బిల్లు చూపించు', 'బిల్లు చదువు', 'ఏమేమి', 'బిల్ చూపించు',
  'பில் காட்டு', 'பில் படி', 'என்னென்ன',
  'बिल दाखवा', 'बिल वाचा', 'काय काय',
  'বিল দেখাও', 'বিল পড়ো', 'কী কী',
];
export const asksReadBill = (normalized: string) => saysAny(normalized, READ_BILL);
