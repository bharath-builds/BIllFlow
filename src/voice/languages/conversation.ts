/**
 * Conversational phrases that are not about items or money: repeat, greetings, thanks,
 * pause and continue, "explain", "show the last bill", refunds, minus amounts and requests
 * BillFlow does not do. They are checked in every language at once, because shopkeepers
 * mix languages ("dobara bolo", "repeat please", "మళ్ళీ చెప్పు").
 *
 * Most groups are matched only as the WHOLE reply (with polite fillers allowed), so
 * "namaste, 2 kilo chawal" or "theek hai do kilo" still go to billing.
 */
import { containsPhrase, stripPhrase } from '../normalizer';

const FILLERS = new Set([
  'ji', 'jee', 'bhai', 'bhaiya', 'please', 'plz', 'sir', 'madam', 'boss', 'anna', 'akka', 'dada', 'didi', 'na', 'zara', 'jara',
  'जी', 'भाई', 'भैया', 'ज़रा', 'जरा', 'అండి', 'అన్నా', 'கொஞ்சம்', 'please', 'ok', 'okay', 'acha', 'accha', 'अच्छा', 'ok', 'once', 'ek', 'baar', 'बार', 'एक',
]);

export const REPEAT = [
  // Hindi
  'dobara bolo', 'dobara boliye', 'dobara batao', 'dobara bataiye', 'phir se bolo', 'phir se boliye', 'phirse bolo', 'fir se bolo', 'fir se boliye', 'fir se batao', 'phir se batao',
  'kya bola', 'kya bole', 'kya kaha', 'kya kahaa', 'suna nahi', 'sunai nahi diya', 'ek baar aur bolo', 'ek baar phir bolo',
  'दोबारा बोलो', 'दोबारा बोलिए', 'दोबारा बताओ', 'फिर से बोलो', 'फिर से बोलिए', 'फिर से बताओ', 'क्या बोला', 'क्या कहा', 'सुना नहीं', 'सुनाई नहीं दिया', 'एक बार और बोलो',
  // English
  'repeat', 'repeat that', 'repeat it', 'say again', 'say that again', 'say it again', 'come again', 'pardon', 'what did you say', 'sorry what', 'didnt hear', 'did not hear', 'i didnt hear',
  // Telugu
  'malli cheppu', 'malli cheppandi', 'malla cheppu', 'inkosari cheppu', 'inkosari cheppandi', 'emannaru', 'emannav', 'vinapadaledu',
  'మళ్ళీ చెప్పు', 'మళ్లీ చెప్పు', 'మళ్ళీ చెప్పండి', 'మళ్లీ చెప్పండి', 'ఇంకోసారి చెప్పు', 'ఇంకోసారి చెప్పండి', 'ఏమన్నారు', 'వినపడలేదు',
  // Tamil, Marathi, Bengali
  'thirumba sollu', 'thirumba sollunga', 'marupadiyum sollu', 'திரும்ப சொல்லு', 'திரும்ப சொல்லுங்க', 'மறுபடியும் சொல்லு', 'என்ன சொன்னீங்க',
  'parat sanga', 'punha sanga', 'परत सांगा', 'पुन्हा सांगा', 'काय म्हणालात',
  'abar bolo', 'abar bolun', 'আবার বলো', 'আবার বলুন', 'কী বললেন',
];

export const GREETING = [
  'namaste', 'namaskar', 'namaskaar', 'pranam', 'ram ram', 'jai shri krishna', 'salaam', 'salam', 'assalamualaikum', 'hello', 'hi', 'hey', 'good morning', 'good afternoon', 'good evening',
  'नमस्ते', 'नमस्कार', 'प्रणाम', 'राम राम', 'सलाम', 'हैलो', 'हेलो',
  'namaskaram', 'నమస్కారం', 'నమస్తే', 'హలో', 'vanakkam', 'வணக்கம்', 'नमस्कार', 'নমস্কার', 'nomoskar', 'হ্যালো',
  'kaise ho', 'kaise hain', 'kya haal hai', 'how are you', 'ela unnaru', 'ela unnav', 'ఎలా ఉన్నారు', 'எப்படி இருக்கீங்க', 'कसे आहात', 'কেমন আছেন', 'कैसे हो', 'कैसे हैं', 'क्या हाल है',
];

export const THANKS = [
  'shukriya', 'dhanyavad', 'dhanyawad', 'thank you', 'thanks', 'thank u', 'thanku', 'thankyou', 'bahut badhiya', 'badhiya', 'mast', 'good', 'very good', 'nice', 'great', 'super',
  'शुक्रिया', 'धन्यवाद', 'थैंक यू', 'बहुत बढ़िया', 'बढ़िया',
  'dhanyavadalu', 'ధన్యవాదాలు', 'థాంక్యూ', 'chala bagundi', 'బాగుంది', 'nandri', 'நன்றி', 'धन्यवाद', 'dhonnobad', 'ধন্যবাদ',
];

export const PAUSE = [
  'ruko', 'ruk jao', 'rukiye', 'ek minute', 'ek min', 'ek second', 'ek sec', 'thoda ruko', 'zara ruko', 'abhi ruko', 'wait', 'wait a minute', 'hold on', 'one minute', 'one second', 'just a minute',
  'रुको', 'रुक जाओ', 'रुकिए', 'एक मिनट', 'एक सेकंड', 'थोड़ा रुको', 'ज़रा रुको',
  'agu', 'aagu', 'okka nimisham', 'ఆగు', 'ఆగండి', 'ఒక్క నిమిషం', 'konjam iru', 'கொஞ்சம் இரு', 'ஒரு நிமிஷம்', 'थांबा', 'एक मिनिट', 'দাঁড়ান', 'এক মিনিট', 'ek minit',
];

export const CONTINUE = [
  'aage', 'aage bolo', 'aage chalo', 'haan bolo', 'bolo', 'boliye', 'chalo', 'chaliye', 'continue', 'go on', 'go ahead', 'carry on', 'resume', 'next',
  'आगे', 'आगे बोलो', 'आगे चलो', 'हाँ बोलो', 'बोलो', 'बोलिए', 'चलो', 'चलिए',
  'cheppu', 'cheppandi', 'kaanivvu', 'చెప్పు', 'చెప్పండి', 'కానివ్వు', 'sollunga', 'சொல்லுங்க', 'बोला', 'सांगा', 'বলুন', 'বলো',
];

export const EXPLAIN = [
  'kaise', 'kaise hua', 'kaise bana', 'kaise aaya', 'kaise hua total', 'kyun', 'kyu', 'kyon', 'samjhao', 'samjhaiye', 'hisaab samjhao', 'hisab samjhao', 'detail batao', 'tod ke batao',
  'कैसे', 'कैसे हुआ', 'कैसे बना', 'कैसे आया', 'क्यों', 'समझाओ', 'समझाइए', 'हिसाब समझाओ', 'तोड़ के बताओ',
  'explain', 'explain that', 'how', 'how come', 'why', 'break it down', 'show the calculation', 'how did you get that', 'what did you do', 'what happened', 'how much is that per kilo',
  'kya kiya', 'क्या किया', 'ఏం చేశావు', 'ఏం చేసావు',
  'ela', 'ela vachindi', 'enduku', 'vivaranga cheppu', 'ఎలా', 'ఎలా వచ్చింది', 'ఎందుకు', 'వివరంగా చెప్పు',
  'eppadi', 'எப்படி', 'ஏன்', 'kasa', 'कसं', 'का', 'kibhabe', 'কীভাবে', 'কেন',
];

/** Read out the last saved bill. ("pichla bill cancel" is checked before this and wins.) */
export const LAST_BILL = [
  'pichla bill', 'pichhla bill', 'pichla bill dikhao', 'pichla bill batao', 'pichla bill kya tha', 'last bill', 'last bill dikhao', 'last bill batao', 'aakhri bill', 'akhri bill',
  'पिछला बिल', 'पिछला बिल दिखाओ', 'पिछला बिल बताओ', 'आखिरी बिल', 'लास्ट बिल',
  'show last bill', 'show the last bill', 'previous bill', 'show previous bill', 'what was the last bill', 'read the last bill',
  'chivari bill', 'pata bill', 'last bill chupinchu', 'చివరి బిల్లు', 'పాత బిల్లు', 'கடைசி பில்', 'शेवटचं बिल', 'मागचं बिल', 'শেষ বিল', 'আগের বিল',
];

/** Money handed back to a customer. Hindi needs "ko" (to): "Ramesh ne wapas diye" is the customer paying. */
export const REFUND_WORDS = ['refund', 'wapas diye', 'wapas de diye', 'wapas kiye', 'vapas diye', 'vapas kiye', 'lauta diye', 'lauta diya', 'lautaya', 'lautaye', 'loutaye', 'wapas kar diye',
  'वापस दिए', 'वापस दिये', 'वापस किए', 'लौटा दिए', 'लौटाए', 'लौटा दिया', 'gave back to', 'returned to', 'paid back to', 'tirigi ichanu', 'tirigi icchanu', 'తిరిగి ఇచ్చాను', 'రీఫండ్'];
const TO_WORDS = ['ko', 'को', 'ki', 'ku', 'to', 'కి', 'కు'];
const BY_WORDS = ['ne', 'ने'];

/** Words that say an amount is negative. */
export const MINUS_WORDS = ['minus', 'negative', 'manfi', 'maainus', 'माइनस', 'ऋण', 'మైనస్', 'மைனஸ்', 'মাইনাস', 'वजा'];

const SEND_MONEY = ['bhej do', 'bhejo', 'bhej dena', 'transfer karo', 'transfer kar do', 'send money', 'send', 'transfer', 'pay karo', 'pay kar do', 'bhejna', 'भेज दो', 'भेजो', 'ट्रांसफर', 'pampu', 'pampinchu', 'పంపు', 'పంపించు', 'அனுப்பு', 'पाठवा', 'পাঠাও'];
const ENTERTAINMENT = ['gaana', 'gana', 'song', 'music', 'joke', 'chutkula', 'kahani', 'story', 'movie', 'film', 'cricket', 'score', 'news', 'khabar', 'mausam', 'weather', 'video', 'youtube',
  'गाना', 'संगीत', 'चुटकुला', 'कहानी', 'फिल्म', 'क्रिकेट', 'खबर', 'मौसम', 'paata', 'పాట', 'సినిమా', 'వాతావరణం', 'பாட்டு', 'गाणं', 'গান',
  'gaane', 'गाने', 'samachar', 'समाचार', 'songs', 'jokes', 'paatalu', 'పాటలు', 'సాంగ్', 'వార్తలు', 'జోక్', 'pattu', 'படம்', 'செய்தி', 'வானிலை', 'गाणे', 'हवामान', 'बातम्या', 'चित्रपट', 'খবর', 'আবহাওয়া', 'সিনেমা', 'গানটা'];
const DELETE_ALL = ['sab delete', 'sab mita do', 'sab hata do', 'sab customer hata', 'sare customer hata', 'delete all', 'delete everything', 'erase all', 'wipe', 'sab kuch mita', 'सब मिटा दो', 'सब डिलीट', 'सब हटा दो', 'అన్నీ తీసేయ్', 'అన్నీ డిలీట్'];

function words(normalized: string): string[] {
  return normalized.split(' ').filter(Boolean);
}

/** The reply is one of the phrases, give or take polite fillers ("dobara bolo na bhai"). */
export function isWhole(normalized: string, phrases: string[]): boolean {
  let rest = normalized;
  let hit = false;
  // Longest phrases first, so "ek baar aur bolo" is not left as "aur" after "bolo".
  for (const p of [...phrases].sort((a, b) => b.length - a.length)) {
    while (containsPhrase(rest, p)) {
      rest = stripPhrase(rest, p);
      hit = true;
    }
  }
  return hit && words(rest).every((w) => FILLERS.has(w));
}

export function saysAny(normalized: string, phrases: string[]): boolean {
  return phrases.some((p) => containsPhrase(normalized, p));
}

/** "Ramesh ko 80 wapas diye", "refund 80 to Ramesh". Not "Ramesh ne wapas diye" (that is a repayment). */
export function isRefund(normalized: string): boolean {
  if (!saysAny(normalized, REFUND_WORDS)) return false;
  const w = words(normalized);
  if (w.some((x) => BY_WORDS.includes(x))) return false;
  return w.includes('refund') || normalized.includes('రీఫండ్') || w.some((x) => TO_WORDS.includes(x)) || /\b(gave|returned|paid) back to\b/.test(normalized);
}

/** "-50", "minus 50", "माइनस पचास". */
export function saysMinus(raw: string, normalized: string): boolean {
  return /(^|[\s₹(])-\s?\d/.test(raw) || words(normalized).some((w) => MINUS_WORDS.includes(w));
}

/** A request BillFlow does not do, or null. Only called when nothing else understood it. */
export function unsupportedKind(normalized: string): 'send_money' | 'entertainment' | 'delete_all' | null {
  if (saysAny(normalized, DELETE_ALL)) return 'delete_all';
  if (saysAny(normalized, SEND_MONEY)) return 'send_money';
  if (words(normalized).some((w) => ENTERTAINMENT.includes(w)) || saysAny(normalized, ENTERTAINMENT.filter((e) => e.includes(' ')))) return 'entertainment';
  return null;
}
