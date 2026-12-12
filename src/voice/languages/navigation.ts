import type { Lang } from '../../types';

/**
 * Voice commands that move around the app instead of touching the books: open a screen, switch the
 * speaking language, show the last receipt, stop listening. Each is recognised only when the whole
 * sentence is made of these words (plus polite fillers), so a sentence with a product, a customer's
 * name or a number is never taken for one.
 */

export type Screen = 'home' | 'billing' | 'customers' | 'products' | 'transactions' | 'settings' | 'metrics';

const SCREEN_WORDS: Record<Screen, string[]> = {
  home: ['home', 'ghar', 'होम', 'హోమ్', 'முகப்பு', 'मुख्य'],
  billing: ['billing', 'counter', 'बिलिंग', 'काउंटर', 'బిల్లింగ్', 'பில்லிங்', 'বিলিং'],
  customers: ['customers', 'customer', 'grahak', 'khata', 'khate', 'khatabook', 'udhaar', 'udhar', 'ग्राहक', 'खाता', 'खाते', 'उधार', 'కస్టమర్లు', 'కస్టమర్', 'ఖాతాలు', 'ఖాతా', 'வாடிக்கையாளர்', 'கணக்கு', 'ग्राहक', 'খাতা', 'গ্রাহক'],
  products: ['products', 'product', 'saaman', 'samaan', 'maal', 'items', 'stock', 'catalogue', 'catalog', 'प्रोडक्ट', 'सामान', 'माल', 'స్టాక్', 'సరుకులు', 'ప్రొడక్ట్స్', 'பொருட்கள்', 'उत्पादने', 'পণ্য'],
  transactions: ['report', 'reports', 'hisaab', 'hisab', 'bikri', 'sales', 'transactions', 'history', 'रिपोर्ट', 'हिसाब', 'बिक्री', 'రిపోర్ట్', 'అమ్మకాలు', 'లెక్కలు', 'அறிக்கை', 'விற்பனை', 'अहवाल', 'বিক্রি', 'রিপোর্ট'],
  settings: ['settings', 'setting', 'सेटिंग', 'सेटिंग्स', 'సెట్టింగ్స్', 'அமைப்புகள்', 'सेटिंग्ज', 'সেটিংস'],
  metrics: ['metrics', 'stats', 'accuracy', 'मेट्रिक्स'],
};

const OPEN_WORDS = new Set([
  'kholo', 'kholiye', 'khol', 'dikhao', 'dikhaiye', 'dikha', 'chalo', 'jao', 'le chalo', 'open', 'show', 'go', 'goto', 'take',
  'खोलो', 'खोलिए', 'दिखाओ', 'दिखाइए', 'चलो', 'जाओ',
  'teruvu', 'terichu', 'chupinchu', 'choopinchu', 'vellu', 'తెరువు', 'తెరవండి', 'చూపించు', 'చూపించండి', 'వెళ్ళు',
  'திற', 'காட்டு', 'போ', 'उघडा', 'दाखवा', 'चला', 'খোলো', 'দেখাও', 'চলো',
]);

const FILLERS = new Set([
  'ka', 'ki', 'ke', 'ko', 'pe', 'par', 'mein', 'me', 'page', 'screen', 'the', 'to', 'my', 'all', 'please', 'zara', 'jara', 'bhai', 'bhaiya', 'sab', 'saare', 'sare', 'list', 'wala', 'wali',
  'का', 'की', 'के', 'को', 'पे', 'पर', 'में', 'पेज', 'सब', 'ज़रा', 'లిస్ట్', 'పేజీ', 'అన్ని', 'ని', 'के', 'सगळे', 'সব',
]);

function words(normalized: string): string[] {
  return normalized.split(' ').filter(Boolean);
}

/** "customers dikhao", "khata kholo", "settings kholo", "go to products", "రిపోర్ట్ చూపించు": the screen, or null. */
export function detectScreen(normalized: string): Screen | null {
  const ws = words(normalized);
  if (ws.length < 2 || ws.length > 6 || ws.some((w) => /\d/.test(w))) return null;
  let screen: Screen | null = null;
  let opens = false;
  for (const w of ws) {
    const s = (Object.keys(SCREEN_WORDS) as Screen[]).find((k) => SCREEN_WORDS[k].includes(w));
    if (s) {
      if (screen && screen !== s) return null;
      screen = s;
    } else if (OPEN_WORDS.has(w)) opens = true;
    else if (!FILLERS.has(w)) return null;
  }
  return screen && opens ? screen : null;
}

const LANG_NAMES: Record<Lang, string[]> = {
  hi: ['hindi', 'हिंदी', 'हिन्दी', 'హిందీ', 'இந்தி', 'হিন্দি'],
  en: ['english', 'angrezi', 'angreji', 'अंग्रेजी', 'अंग्रेज़ी', 'इंग्लिश', 'ఇంగ్లీష్', 'ఇంగ్లీషు', 'ஆங்கிலம்', 'ஆங்கில', 'इंग्रजी', 'ইংরেজি'],
  te: ['telugu', 'तेलुगु', 'तेलगु', 'తెలుగు', 'தெலுங்கு', 'তেলুগু'],
  ta: ['tamil', 'तमिल', 'తమిళం', 'தமிழ்', 'தமிழ', 'তামিল'],
  mr: ['marathi', 'मराठी', 'మరాఠీ', 'மராத்தி', 'মারাঠি'],
  bn: ['bengali', 'bangla', 'बंगाली', 'बांग्ला', 'బెంగాలీ', 'வங்காளம்', 'বাংলা', 'বাংলায়'],
};

const SWITCH_WORDS = new Set([
  'mein', 'me', 'main', 'bolo', 'boliye', 'baat', 'karo', 'kariye', 'switch', 'change', 'language', 'bhasha', 'bhaasha', 'speak', 'talk', 'in', 'to', 'please', 'ab', 'se', 'kar', 'do',
  'में', 'बोलो', 'बोलिए', 'बात', 'करो', 'भाषा', 'अब', 'करें',
  'lo', 'matladu', 'matladandi', 'maatladu', 'cheppu', 'bhasha', 'లో', 'మాట్లాడు', 'మాట్లాడండి', 'భాష', 'మార్చు', 'చెప్పు',
  'பேசு', 'பேசுங்க', 'மொழி', 'ல', 'बोला', 'भाषा', 'मध्ये', 'বলো', 'বলুন', 'ভাষা', 'তে',
]);

/** "Telugu mein baat karo", "switch to Hindi", "తెలుగులో మాట్లాడు", "language Tamil": the language, or null. */
export function detectLanguageSwitch(normalized: string): Lang | null {
  // Telugu and Tamil glue the "in" ending on: "తెలుగులో", "தமிழில்", "বাংলায়".
  const ws = words(normalized).map((w) => w.replace(/(లో|த்தில்|ில்|ல்|তে|য়)$/u, '') || w);
  if (ws.length > 6 || ws.some((w) => /\d/.test(w))) return null;
  // Just the language's name ("Telugu", "हिंदी"): a switch.
  if (ws.length === 1) return (Object.keys(LANG_NAMES) as Lang[]).find((k) => LANG_NAMES[k].includes(ws[0])) ?? null;
  let lang: Lang | null = null;
  let switching = false;
  for (const w of ws) {
    const l = (Object.keys(LANG_NAMES) as Lang[]).find((k) => LANG_NAMES[k].includes(w));
    if (l) {
      if (lang && lang !== l) return null;
      lang = l;
    } else if (SWITCH_WORDS.has(w)) switching = true;
    else return null;
  }
  return lang && switching ? lang : null;
}

const RECEIPT_WORDS = ['receipt', 'raseed', 'rasid', 'raseedh', 'रसीद', 'రసీదు', 'ரசீது', 'पावती', 'রসিদ', 'invoice'];
const SEND_WORDS = new Set(['bhejo', 'bhej', 'send', 'share', 'whatsapp', 'print', 'dikhao', 'show', 'do', 'de', 'karo', 'भेजो', 'दिखाओ', 'व्हाट्सएप', 'పంపు', 'పంపండి', 'చూపించు', 'வாட்ஸ்அப்', 'அனுப்பு', 'पाठवा', 'পাঠাও']);
const BILL_WORDS = new Set(['bill', 'बिल', 'బిల్లు', 'பில்', 'বিল']);

/** "receipt bhejo", "bill WhatsApp karo", "send the receipt", "రసీదు పంపు": open the last bill's receipt. */
export function asksReceipt(normalized: string): boolean {
  const ws = words(normalized);
  if (ws.length > 7 || ws.some((w) => /\d/.test(w))) return false;
  if (ws.some((w) => RECEIPT_WORDS.includes(w))) return true;
  return ws.some((w) => BILL_WORDS.has(w)) && ws.some((w) => w === 'whatsapp' || w === 'व्हाट्सएप' || w === 'share' || w === 'print' || w === 'send' || w === 'పంపు' || w === 'bhejo' || w === 'भेजो') && ws.every((w) => BILL_WORDS.has(w) || SEND_WORDS.has(w) || FILLERS.has(w) || w === 'last' || w === 'pichla' || w === 'पिछला');
}

const STOP_LISTENING = [
  'mic band karo', 'mic band kar do', 'mic band', 'mike band karo', 'sunna band karo', 'sunna band', 'band karo sunna', 'stop listening', 'mic off', 'turn off mic', 'turn off the mic', 'stop the mic',
  'माइक बंद करो', 'माइक बंद', 'सुनना बंद करो', 'मैं बाद में बोलूंगा',
  'mic aapu', 'mike aapu', 'మైక్ ఆపు', 'మైక్ ఆపండి', 'వినడం ఆపు', 'மைக் நிறுத்து', 'माइक बंद करा', 'মাইক বন্ধ করো',
];

/** "mic band karo", "stop listening": end hands-free listening. */
export function asksStopListening(normalized: string): boolean {
  return STOP_LISTENING.includes(normalized.trim());
}

const SCREEN_LABEL: Record<Lang, Record<Screen, string>> = {
  hi: { home: 'Home', billing: 'Bill', customers: 'Khata', products: 'Saamaan', transactions: 'Hisaab', settings: 'Settings', metrics: 'Metrics' },
  en: { home: 'Home', billing: 'Billing', customers: 'Customers', products: 'Products', transactions: 'Reports', settings: 'Settings', metrics: 'Metrics' },
  te: { home: 'హోమ్', billing: 'బిల్లు', customers: 'ఖాతాలు', products: 'సరుకులు', transactions: 'లెక్కలు', settings: 'సెట్టింగ్స్', metrics: 'Metrics' },
  ta: { home: 'முகப்பு', billing: 'பில்', customers: 'கணக்குகள்', products: 'பொருட்கள்', transactions: 'அறிக்கை', settings: 'அமைப்புகள்', metrics: 'Metrics' },
  mr: { home: 'Home', billing: 'बिल', customers: 'खाते', products: 'माल', transactions: 'हिशोब', settings: 'सेटिंग्ज', metrics: 'Metrics' },
  bn: { home: 'Home', billing: 'বিল', customers: 'খাতা', products: 'পণ্য', transactions: 'হিসাব', settings: 'সেটিংস', metrics: 'Metrics' },
};

const OPENED: Record<Lang, (s: string) => string> = {
  hi: (s) => `${s} khol diya.`,
  en: (s) => `Opened ${s}.`,
  te: (s) => `${s} తెరిచాను.`,
  ta: (s) => `${s} திறந்தேன்.`,
  mr: (s) => `${s} उघडले.`,
  bn: (s) => `${s} খুললাম।`,
};

export const openedScreen = (lang: Lang, screen: Screen) => OPENED[lang](SCREEN_LABEL[lang][screen]);

/** Said in the new language, so the shopkeeper hears the switch worked. */
export const LANGUAGE_SWITCHED: Record<Lang, string> = {
  hi: 'Theek hai, ab Hindi mein baat karte hain.',
  en: "Okay, let's talk in English now.",
  te: 'సరే, ఇప్పుడు తెలుగులో మాట్లాడుకుందాం.',
  ta: 'சரி, இனி தமிழில் பேசலாம்.',
  mr: 'ठीक आहे, आता मराठीत बोलूया.',
  bn: 'ঠিক আছে, এখন বাংলায় কথা বলি।',
};

export const RECEIPT_OPENED: Record<Lang, (n: number) => string> = {
  hi: (n) => `Bill ${n} ki raseed khol di. WhatsApp ya print kar sakte hain.`,
  en: (n) => `Receipt for bill ${n} is open. You can share it on WhatsApp or print it.`,
  te: (n) => `బిల్లు ${n} రసీదు తెరిచాను. WhatsApp లో పంపవచ్చు లేదా ప్రింట్ చేయవచ్చు.`,
  ta: (n) => `பில் ${n} ரசீது திறந்தது. WhatsApp அல்லது print செய்யலாம்.`,
  mr: (n) => `बिल ${n} ची पावती उघडली. WhatsApp किंवा print करा.`,
  bn: (n) => `বিল ${n}-এর রসিদ খোলা হলো। WhatsApp বা print করুন।`,
};

export const NO_RECEIPT: Record<Lang, string> = {
  hi: 'Abhi koi bill save nahi hua. Pehle bill banaiye.',
  en: 'No bill has been saved yet. Make a bill first.',
  te: 'ఇంకా బిల్లు సేవ్ కాలేదు. ముందు బిల్లు చేయండి.',
  ta: 'இன்னும் பில் சேமிக்கவில்லை.',
  mr: 'अजून बिल जतन झाले नाही.',
  bn: 'এখনও কোনো বিল সেভ হয়নি।',
};

export const STOPPED_LISTENING: Record<Lang, string> = {
  hi: 'Theek hai, mic band. Bolna ho to mic dabaiye.',
  en: 'Okay, the mic is off. Tap the mic when you want to talk.',
  te: 'సరే, మైక్ ఆపాను. మాట్లాడాలంటే మైక్ నొక్కండి.',
  ta: 'சரி, மைக் நிறுத்தினேன்.',
  mr: 'ठीक आहे, माइक बंद.',
  bn: 'ঠিক আছে, মাইক বন্ধ।',
};
