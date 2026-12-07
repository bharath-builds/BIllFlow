import type { Lang, PaidMethod } from '../../types';
import type { RecognitionErrorCode } from '../recognition';

/**
 * Replies added for the finale fixes: amount billing, the "bas" save gate, refunds and advances,
 * repeat / explain / pause, the last bill, and requests BillFlow does not handle.
 * Hindi, English and Telugu are written by hand; Tamil, Marathi and Bengali keep each reply short.
 */
export interface TurnMessages {
  /** "₹25 mein kitne Parle-G?" — an amount that does not buy a whole number of a counted item. */
  needQty(name: string, amount: string): string;
  /** "50 ka dhaniya" with no rate known: the rate is asked, then the quantity is worked out. */
  needRateForAmount(name: string, amount: string): string;
  /** "₹50 ka chawal: 0.833 kilo (₹60 kilo)." */
  amountLine(name: string, amount: string, qty: string, unit: string, rate: string): string;
  /** "150 litre tel, 27000 rupaye? Bahut zyada lag raha hai. Sahi hai?" */
  largeLine(name: string, qty: string, unit: string, total: string): string;
  /** "Total 305 rupaye, 3 saamaan. Cash mila? 'Haan' boliye, ya 'UPI' ya 'Ramesh ke khate mein'." */
  finishBill(total: string, count: number): string;
  negative: string;
  nothingToRepeat: string;
  greeting: string;
  thanks: string;
  paused: string;
  continued(total: string | null, count: number): string;
  /** "Maine yeh kiya: …" */
  explain(what: string): string;
  nothingToExplain: string;
  lastBill(number: number, total: string, method: string, items: string): string;
  noLastBill: string;
  unsupported(kind: 'send_money' | 'entertainment' | 'delete_all' | 'other'): string;
  methodLabel(m: PaidMethod): string;
  confirmRefund(name: string, amount: string, method: string, advance: string): string;
  refundSaved(name: string, amount: string, method: string, advanceLeft: string): string;
  noAdvance(name: string): string;
  refundTooMuch(name: string, advance: string): string;
  /** After a reversal or a move: the customer paid more than they now owe. */
  advanceNote(name: string, amount: string): string;
  /** A rate said on purpose while billing changed the catalogue: said out loud, never silent. */
  rateRemembered(list: string): string;
  saveFailed: string;
  /** Amount explanation kept for "kaise?" / "explain". */
  explainAmount(amount: string, rate: string, unit: string, qty: string): string;
  explainDerived(total: string, qty: string, unit: string, rate: string): string;
  /** "Ramesh ne 200 UPI se diye" — the way a repayment came in, read back in the question. */
  paymentBy(method: string): string;
  /** "Naya customer banao" with no name: the name is asked, and the next answer is taken as it. */
  askCustomerName: string;
  /** A new customer's khata is open, and how to put a bill on it. */
  khataOpened(name: string): string;
}

const hi: TurnMessages = {
  needQty: (n, a) => `${a} rupaye mein kitne ${n}?`,
  needRateForAmount: (n, a) => `${n} ka rate kya hai? Phir ${a} rupaye ka jitna banta hai utna jodunga.`,
  amountLine: (n, a, q, u, r) => `${a} rupaye ka ${n}: ${q} ${u} (${r} rupaye ${u}).`,
  largeLine: (n, q, u, t) => `${q} ${u} ${n}, ${t} rupaye? Yeh bahut zyada lag raha hai. Sahi hai?`,
  finishBill: (t, c) => `Total ${t} rupaye, ${c} saamaan. Cash mila? "Haan" boliye, ya "UPI" ya "Ramesh ke khate mein".`,
  negative: 'Minus mein rakam nahi le sakte. Sahi rakam boliye.',
  nothingToRepeat: 'Abhi dohrane ke liye kuch nahi hai.',
  greeting: 'Namaste! Boliye, kya dena hai?',
  thanks: 'Dhanyavaad! Aur kuch?',
  paused: 'Theek hai, ruk gaya. Jab tayyar hon, "chalo" boliye. Bill khula hai.',
  continued: (t, c) => (t === null ? 'Haan, boliye. Bill abhi khaali hai.' : `Haan, boliye. Bill mein ${c} saamaan, total ${t} rupaye.`),
  explain: (w) => `Maine yeh kiya: ${w}`,
  nothingToExplain: 'Abhi samjhane ke liye kuch nahi hai.',
  lastBill: (n, t, m, i) => `Pichla bill #${n}: ${t} rupaye, ${m}. ${i}.`,
  noLastBill: 'Abhi tak koi bill save nahi hua.',
  unsupported: (k) =>
    k === 'send_money'
      ? 'Paise bhejna BillFlow nahi karta. Main bill, udhaar aur hisaab rakhta hoon. Kisi ne paise diye hain to boliye "Ramesh ne 200 diye".'
      : k === 'entertainment'
        ? 'Yeh main nahi kar sakta. Main dukaan ke bill aur udhaar ke liye hoon.'
        : k === 'delete_all'
          ? 'Sab kuch ek saath awaaz se delete nahi hota. Ek bill hatane ke liye boliye "pichla bill cancel karo".'
          : 'Yeh main abhi nahi kar sakta. "Madad" boliye, main bataunga kya kar sakta hoon.',
  methodLabel: (m) => (m === 'upi' ? 'UPI' : 'cash'),
  confirmRefund: (n, a, m, adv) => `${n} ka ${adv} rupaye advance hai. ${a} rupaye ${m} mein wapas diye? "Haan" boliye.`,
  refundSaved: (n, a, m, left) => `${n} ko ${a} rupaye ${m} mein wapas likh diye. Bacha advance ${left} rupaye.`,
  noAdvance: (n) => `${n} ka koi advance nahi hai, wapas dene ko kuch nahi.`,
  refundTooMuch: (n, adv) => `${n} ka advance sirf ${adv} rupaye hai. Usse zyada wapas nahi likh sakte.`,
  advanceNote: (n, a) => `${n} ne ${a} rupaye zyada diye hain: yeh unka advance hai.`,
  rateRemembered: (l) => `Naya rate yaad rakha: ${l}.`,
  saveFailed: 'Save nahi hua: phone mein jagah kam ho sakti hai. Kuch nahi badla, dobara koshish kijiye.',
  explainAmount: (a, r, u, q) => `${a} rupaye ÷ ${r} rupaye ${u} = ${q} ${u}.`,
  explainDerived: (t, q, u, r) => `${t} rupaye ÷ ${q} ${u} = ${r} rupaye ${u}. Dukaan ka rate nahi badla.`,
  paymentBy: (m) => `(${m})`,
  askCustomerName: 'Naye customer ka naam kya hai?',
  khataOpened: (n) => `${n} ka naya khata khul gaya. Udhaar likhne ke liye boliye: "${n} ke khate mein daal do".`,
};

const en: TurnMessages = {
  needQty: (n, a) => `How many ${n} for ${a} rupees?`,
  needRateForAmount: (n, a) => `What is the rate of ${n}? Then I'll add ${a} rupees' worth.`,
  amountLine: (n, a, q, u, r) => `${a} rupees of ${n}: ${q} ${u} (${r} rupees a ${u}).`,
  largeLine: (n, q, u, t) => `${q} ${u} of ${n}, ${t} rupees? That looks very large. Is it right?`,
  finishBill: (t, c) => `Total ${t} rupees, ${c} items. Paid in cash? Say "yes", or "UPI", or "on Ramesh's account".`,
  negative: 'I can\'t take a minus amount. Please say the right amount.',
  nothingToRepeat: 'Nothing to repeat yet.',
  greeting: 'Hello! What would you like?',
  thanks: 'Thank you! Anything else?',
  paused: 'Okay, paused. Say "continue" when you\'re ready. The bill stays open.',
  continued: (t, c) => (t === null ? 'Yes, go ahead. The bill is empty.' : `Yes, go ahead. ${c} items on the bill, total ${t} rupees.`),
  explain: (w) => `Here's what I did: ${w}`,
  nothingToExplain: 'Nothing to explain yet.',
  lastBill: (n, t, m, i) => `Last bill #${n}: ${t} rupees, ${m}. ${i}.`,
  noLastBill: 'No bill has been saved yet.',
  unsupported: (k) =>
    k === 'send_money'
      ? 'BillFlow doesn\'t send money. I keep bills, credit and accounts. If someone paid you, say "Ramesh paid 200".'
      : k === 'entertainment'
        ? 'I can\'t do that. I\'m here for shop bills and credit.'
        : k === 'delete_all'
          ? 'Everything can\'t be deleted by voice. To remove one bill, say "cancel the last bill".'
          : 'I can\'t do that yet. Say "help" to hear what I can do.',
  methodLabel: (m) => (m === 'upi' ? 'UPI' : 'cash'),
  confirmRefund: (n, a, m, adv) => `${n} has an advance of ${adv} rupees. Gave back ${a} rupees in ${m}? Say "yes".`,
  refundSaved: (n, a, m, left) => `Recorded ${a} rupees given back to ${n} in ${m}. Advance left: ${left} rupees.`,
  noAdvance: (n) => `${n} has no advance; nothing to give back.`,
  refundTooMuch: (n, adv) => `${n}'s advance is only ${adv} rupees. I can't record more than that.`,
  advanceNote: (n, a) => `${n} has paid ${a} rupees more than they owe: that's their advance.`,
  rateRemembered: (l) => `New rate remembered: ${l}.`,
  saveFailed: 'Couldn\'t save: the phone may be low on space. Nothing changed; please try again.',
  explainAmount: (a, r, u, q) => `${a} rupees ÷ ${r} rupees a ${u} = ${q} ${u}.`,
  explainDerived: (t, q, u, r) => `${t} rupees ÷ ${q} ${u} = ${r} rupees a ${u}. The shop's rate was not changed.`,
  paymentBy: (m) => `(${m})`,
  askCustomerName: "What is the new customer's name?",
  khataOpened: (n) => `${n} is added, with a new khata. To put a bill on it, say "put it on ${n}'s account".`,
};

const te: TurnMessages = {
  needQty: (n, a) => `${a} రూపాయలకు ఎన్ని ${n}?`,
  needRateForAmount: (n, a) => `${n} రేటు ఎంత? తర్వాత ${a} రూపాయలకు ఎంత వస్తుందో అంత కలుపుతాను.`,
  amountLine: (n, a, q, u, r) => `${a} రూపాయల ${n}: ${q} ${u} (${u}కి ${r} రూపాయలు).`,
  largeLine: (n, q, u, t) => `${q} ${u} ${n}, ${t} రూపాయలా? ఇది చాలా ఎక్కువగా ఉంది. సరైనదేనా?`,
  finishBill: (t, c) => `మొత్తం ${t} రూపాయలు, ${c} వస్తువులు. నగదు వచ్చిందా? "అవును" అనండి, లేదా "UPI" లేదా "రమేష్ ఖాతాలో" అనండి.`,
  negative: 'మైనస్ మొత్తం తీసుకోలేను. సరైన మొత్తం చెప్పండి.',
  nothingToRepeat: 'మళ్ళీ చెప్పడానికి ఇంకా ఏమీ లేదు.',
  greeting: 'నమస్తే! చెప్పండి, ఏం కావాలి?',
  thanks: 'ధన్యవాదాలు! ఇంకేమైనా?',
  paused: 'సరే, ఆగాను. సిద్ధమైనప్పుడు "కొనసాగించు" అనండి. బిల్లు తెరిచే ఉంది.',
  continued: (t, c) => (t === null ? 'చెప్పండి. బిల్లు ఖాళీగా ఉంది.' : `చెప్పండి. బిల్లులో ${c} వస్తువులు, మొత్తం ${t} రూపాయలు.`),
  explain: (w) => `నేను చేసింది: ${w}`,
  nothingToExplain: 'వివరించడానికి ఇంకా ఏమీ లేదు.',
  lastBill: (n, t, m, i) => `చివరి బిల్లు #${n}: ${t} రూపాయలు, ${m}. ${i}.`,
  noLastBill: 'ఇంకా ఏ బిల్లూ సేవ్ కాలేదు.',
  unsupported: (k) =>
    k === 'send_money'
      ? 'BillFlow డబ్బు పంపదు. నేను బిల్లులు, అప్పు, లెక్కలు చూసుకుంటాను. ఎవరైనా డబ్బు ఇస్తే "రమేష్ 200 ఇచ్చాడు" అనండి.'
      : k === 'entertainment'
        ? 'అది నేను చేయలేను. నేను షాపు బిల్లులు, అప్పుల కోసం.'
        : k === 'delete_all'
          ? 'అన్నీ ఒకేసారి వాయిస్‌తో తీసేయలేము. ఒక బిల్లు రద్దు చేయడానికి "చివరి బిల్లు రద్దు చేయి" అనండి.'
          : 'అది ఇంకా చేయలేను. "సహాయం" అంటే నేను ఏం చేయగలనో చెబుతాను.',
  methodLabel: (m) => (m === 'upi' ? 'UPI' : 'నగదు'),
  confirmRefund: (n, a, m, adv) => `${n}కి ${adv} రూపాయల అడ్వాన్స్ ఉంది. ${a} రూపాయలు ${m}లో తిరిగి ఇచ్చారా? "అవును" అనండి.`,
  refundSaved: (n, a, m, left) => `${n}కి ${a} రూపాయలు ${m}లో తిరిగి ఇచ్చినట్టు రాశాను. మిగిలిన అడ్వాన్స్ ${left} రూపాయలు.`,
  noAdvance: (n) => `${n}కి అడ్వాన్స్ ఏమీ లేదు; తిరిగి ఇవ్వాల్సింది ఏమీ లేదు.`,
  refundTooMuch: (n, adv) => `${n} అడ్వాన్స్ ${adv} రూపాయలు మాత్రమే. అంతకంటే ఎక్కువ రాయలేను.`,
  advanceNote: (n, a) => `${n} బాకీ కంటే ${a} రూపాయలు ఎక్కువ ఇచ్చారు: అది వారి అడ్వాన్స్.`,
  rateRemembered: (l) => `కొత్త రేటు గుర్తుపెట్టుకున్నాను: ${l}.`,
  saveFailed: 'సేవ్ కాలేదు: ఫోన్‌లో స్థలం తక్కువగా ఉండొచ్చు. ఏమీ మారలేదు, మళ్ళీ ప్రయత్నించండి.',
  explainAmount: (a, r, u, q) => `${a} రూపాయలు ÷ ${u}కి ${r} రూపాయలు = ${q} ${u}.`,
  explainDerived: (t, q, u, r) => `${t} రూపాయలు ÷ ${q} ${u} = ${u}కి ${r} రూపాయలు. షాపు రేటు మారలేదు.`,
  paymentBy: (m) => `(${m})`,
  askCustomerName: 'కొత్త కస్టమర్ పేరు ఏమిటి?',
  khataOpened: (n) => `${n} పేరుతో కొత్త ఖాతా తెరిచాను. అప్పు రాయాలంటే "${n} ఖాతాలో రాయి" అని చెప్పండి.`,
};

const ta: TurnMessages = {
  ...en,
  needQty: (n, a) => `${a} ரூபாய்க்கு எத்தனை ${n}?`,
  needRateForAmount: (n, a) => `${n} விலை என்ன? பிறகு ${a} ரூபாய்க்கு சேர்க்கிறேன்.`,
  amountLine: (n, a, q, u, r) => `${a} ரூபாய் ${n}: ${q} ${u} (${u} ${r} ரூபாய்).`,
  largeLine: (n, q, u, t) => `${q} ${u} ${n}, ${t} ரூபாயா? இது மிக அதிகம். சரியா?`,
  finishBill: (t, c) => `மொத்தம் ${t} ரூபாய், ${c} பொருட்கள். ரொக்கமா? "ஆமா" சொல்லுங்க, அல்லது "UPI" அல்லது வாடிக்கையாளர் கணக்கு.`,
  negative: 'மைனஸ் தொகை எடுக்க முடியாது. சரியான தொகை சொல்லுங்க.',
  greeting: 'வணக்கம்! சொல்லுங்க, என்ன வேணும்?',
  thanks: 'நன்றி! வேற ஏதாவது?',
  paused: 'சரி, நிறுத்தினேன். தயாரானதும் "தொடரு" சொல்லுங்க.',
  noLastBill: 'இன்னும் பில் எதுவும் சேமிக்கப்படவில்லை.',
  methodLabel: (m) => (m === 'upi' ? 'UPI' : 'ரொக்கம்'),
  saveFailed: 'சேமிக்க முடியவில்லை. எதுவும் மாறவில்லை, மீண்டும் முயற்சிக்கவும்.',
  askCustomerName: 'புதிய வாடிக்கையாளர் பெயர் என்ன?',
  khataOpened: (n) => `${n} பெயரில் புதிய கணக்கு திறந்தேன்.`,
};

const mr: TurnMessages = {
  ...en,
  needQty: (n, a) => `${a} रुपयांत किती ${n}?`,
  needRateForAmount: (n, a) => `${n} चा दर काय? मग ${a} रुपयांचे तेवढे जोडतो.`,
  amountLine: (n, a, q, u, r) => `${a} रुपयांचे ${n}: ${q} ${u} (${r} रुपये ${u}).`,
  largeLine: (n, q, u, t) => `${q} ${u} ${n}, ${t} रुपये? हे खूप जास्त वाटतं. बरोबर आहे का?`,
  finishBill: (t, c) => `एकूण ${t} रुपये, ${c} वस्तू. रोख मिळाले? "हो" म्हणा, किंवा "UPI" किंवा ग्राहकाच्या खात्यात.`,
  negative: 'वजा रक्कम घेता येत नाही. बरोबर रक्कम सांगा.',
  greeting: 'नमस्कार! सांगा, काय देऊ?',
  thanks: 'धन्यवाद! आणखी काही?',
  paused: 'ठीक आहे, थांबलो. तयार झाल्यावर "चला" म्हणा.',
  noLastBill: 'अजून कोणतेही बिल सेव्ह झालेले नाही.',
  methodLabel: (m) => (m === 'upi' ? 'UPI' : 'रोख'),
  saveFailed: 'सेव्ह झाले नाही. काहीही बदलले नाही, पुन्हा प्रयत्न करा.',
  askCustomerName: 'नवीन ग्राहकाचे नाव काय?',
  khataOpened: (n) => `${n} यांचे नवीन खाते उघडले.`,
};

const bn: TurnMessages = {
  ...en,
  needQty: (n, a) => `${a} টাকায় কতগুলো ${n}?`,
  needRateForAmount: (n, a) => `${n}-এর দাম কত? তারপর ${a} টাকার যোগ করব।`,
  amountLine: (n, a, q, u, r) => `${a} টাকার ${n}: ${q} ${u} (${u} ${r} টাকা)।`,
  largeLine: (n, q, u, t) => `${q} ${u} ${n}, ${t} টাকা? এটা অনেক বেশি মনে হচ্ছে। ঠিক আছে?`,
  finishBill: (t, c) => `মোট ${t} টাকা, ${c}টি জিনিস। নগদ পেয়েছেন? "হ্যাঁ" বলুন, বা "UPI" বা খদ্দেরের খাতায়।`,
  negative: 'মাইনাস টাকা নেওয়া যায় না। সঠিক টাকা বলুন।',
  greeting: 'নমস্কার! বলুন, কী দেব?',
  thanks: 'ধন্যবাদ! আর কিছু?',
  paused: 'ঠিক আছে, থামলাম। তৈরি হলে "চলো" বলুন।',
  noLastBill: 'এখনও কোনো বিল সেভ হয়নি।',
  methodLabel: (m) => (m === 'upi' ? 'UPI' : 'নগদ'),
  saveFailed: 'সেভ হয়নি। কিছুই বদলায়নি, আবার চেষ্টা করুন।',
  askCustomerName: 'নতুন খদ্দেরের নাম কী?',
  khataOpened: (n) => `${n}-এর নতুন খাতা খোলা হল।`,
};

const MESSAGES: Record<Lang, TurnMessages> = { hi, en, te, ta, mr, bn };

export function turnMessages(lang: Lang): TurnMessages {
  return MESSAGES[lang] ?? en;
}

/** Microphone and recognition errors, said in the shop's language. Empty: nothing to show. */
export type VoiceErrorText = Record<RecognitionErrorCode, string> & { offline: string };

const EN_ERRORS: VoiceErrorText = {
  'no-speech': '',
  'not-allowed': 'Microphone access is blocked. You can type commands below — everything else works the same.',
  unsupported: 'This browser does not support speech recognition. Type commands below, or use Chrome or Edge for voice.',
  network: 'Voice recognition needs an internet connection in this browser. Typing and manual billing still work offline.',
  language: 'Speech recognition for this language is not available in this browser. Try typing, or switch language in Settings.',
  aborted: '',
  service: 'Speech recognition on this computer did not answer. Tap the microphone to try again; the browser’s recognition is used if it is still down.',
  other: 'The microphone stopped unexpectedly. Please tap and try again.',
  offline: 'You are offline and the offline speech engine on this computer is not running. Type below — billing works the same.',
};

const HI_ERRORS: VoiceErrorText = {
  'no-speech': '',
  'not-allowed': 'Mic ki permission band hai. Neeche type kijiye — baaki sab waise hi chalega.',
  unsupported: 'Is browser mein awaaz pehchanna nahi hai. Neeche type kijiye, ya Chrome/Edge kholiye.',
  network: 'Is browser mein awaaz ke liye internet chahiye. Type karke aur buttons se bill offline bhi banta hai.',
  language: 'Is browser mein yeh bhasha awaaz se nahi chalti. Type kijiye, ya Settings mein bhasha badaliye.',
  aborted: '',
  service: 'Is computer ki awaaz service ne jawab nahi diya. Mic dobara dabaiye.',
  other: 'Mic achanak ruk gaya. Dobara dabaiye.',
  offline: 'Internet nahi hai aur offline awaaz service chalu nahi hai. Neeche type kijiye — bill waise hi banega.',
};

const TE_ERRORS: VoiceErrorText = {
  'no-speech': '',
  'not-allowed': 'మైక్ అనుమతి లేదు. కింద టైప్ చేయండి — మిగతావన్నీ అలాగే పనిచేస్తాయి.',
  unsupported: 'ఈ బ్రౌజర్‌లో వాయిస్ గుర్తింపు లేదు. కింద టైప్ చేయండి, లేదా Chrome/Edge వాడండి.',
  network: 'ఈ బ్రౌజర్‌లో వాయిస్‌కు ఇంటర్నెట్ కావాలి. టైప్ చేసి, బటన్లతో ఆఫ్‌లైన్‌లోనూ బిల్లు చేయవచ్చు.',
  language: 'ఈ బ్రౌజర్‌లో ఈ భాషకు వాయిస్ లేదు. టైప్ చేయండి, లేదా సెట్టింగ్స్‌లో భాష మార్చండి.',
  aborted: '',
  service: 'ఈ కంప్యూటర్‌లోని వాయిస్ సర్వీస్ స్పందించలేదు. మైక్ మళ్ళీ నొక్కండి.',
  other: 'మైక్ అకస్మాత్తుగా ఆగిపోయింది. మళ్ళీ నొక్కండి.',
  offline: 'ఇంటర్నెట్ లేదు, ఆఫ్‌లైన్ వాయిస్ సర్వీస్ నడవడం లేదు. కింద టైప్ చేయండి — బిల్లు అలాగే అవుతుంది.',
};

export function voiceErrors(lang: Lang): VoiceErrorText {
  return lang === 'hi' ? HI_ERRORS : lang === 'te' ? TE_ERRORS : EN_ERRORS;
}
