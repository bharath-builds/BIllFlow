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
  /** "doodh ka rate kya hai": the catalogue rate, read out. Nothing is added to the bill. */
  priceIs(name: string, rate: string, unit: string): string;
  /** The same question for a line already on the bill: its quantity and line total too. */
  priceOnBill(name: string, qty: string, unit: string, total: string, rate: string): string;
  /** "do kilo cheeni kitne ki": what that quantity would cost. Nothing is added. */
  priceFor(name: string, qty: string, unit: string, total: string): string;
  noRate(name: string): string;
  /** "who owes me the most": the largest balances, highest first ("Ramesh 250, Sunita 120"). */
  topDebtors(list: string, total: string): string;
  noDebtors: string;
  /** "sabse zyada kya bika": products on the most bills in the last 30 days. */
  topProducts(list: string): string;
  noSales: string;
  stockLeft(name: string, qty: string, unit: string): string;
  stockNotTracked(name: string): string;
  lowStock(list: string): string;
  noLowStock: string;
  noStockTracked: string;
  /** "chawal ka rate 70": the saved rate changes only after a yes. */
  confirmRate(name: string, from: string, to: string, unit: string): string;
  /** "500 ka note diya": what to hand back, then the usual cash question. */
  changeDue(given: string, total: string, back: string): string;
  rateChanged(name: string, to: string, unit: string): string;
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
  priceIs: (n, r, u) => `${n} ${r} rupaye ${u} hai.`,
  priceOnBill: (n, q, u, t, r) => `Bill mein ${n} ${q} ${u}, ${t} rupaye. Rate ${r} rupaye ${u}.`,
  priceFor: (n, q, u, t) => `${q} ${u} ${n} ${t} rupaye ka hoga. Bill mein jodna ho to boliye "${q} ${u} ${n}".`,
  noRate: (n) => `${n} ka rate abhi save nahi hai. Boliye "${n} ka rate 50".`,
  topDebtors: (l, t) => `Sabse zyada baaki: ${l}. Kul baaki ${t} rupaye.`,
  noDebtors: 'Kisi ka koi baaki nahi hai.',
  topProducts: (l) => `Pichhle 30 din mein sabse zyada bika: ${l}.`,
  noSales: 'Pichhle 30 din mein koi bikri nahi hui.',
  stockLeft: (n, q, u) => `${n} ${q} ${u} bacha hai.`,
  stockNotTracked: (n) => `${n} ka stock gina nahi ja raha. Products mein "Track stock" chalu kijiye.`,
  lowStock: (l) => `Stock kam hai: ${l}.`,
  noLowStock: 'Sab ka stock theek hai.',
  noStockTracked: 'Abhi kisi saamaan ka stock gina nahi ja raha. Products mein "Track stock" chalu kijiye.',
  confirmRate: (n, f, t, u) => `${n} ka rate ${f} se ${t} rupaye ${u} kar doon? Aage ke bills mein naya rate lagega.`,
  rateChanged: (n, t, u) => `${n} ka naya rate ${t} rupaye ${u}.`,
  changeDue: (g, t, b) => `${g} mein se ${t} ka bill. ${b} rupaye wapas dijiye. Cash bill save karein? "Haan" boliye.`,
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
  priceIs: (n, r, u) => `${n} is ${r} rupees a ${u}.`,
  priceOnBill: (n, q, u, t, r) => `${n} on the bill: ${q} ${u}, ${t} rupees, at ${r} rupees a ${u}.`,
  priceFor: (n, q, u, t) => `${q} ${u} ${n} would be ${t} rupees. To add it, say "${q} ${u} ${n}".`,
  noRate: (n) => `No rate is saved for ${n} yet. Say "${n} rate 50".`,
  topDebtors: (l, t) => `Most owed: ${l}. ${t} rupees outstanding in total.`,
  noDebtors: 'Nobody owes you anything right now.',
  topProducts: (l) => `Best sellers in the last 30 days: ${l}.`,
  noSales: 'No sales in the last 30 days.',
  stockLeft: (n, q, u) => `${q} ${u} of ${n} left in stock.`,
  stockNotTracked: (n) => `Stock isn't tracked for ${n}. Turn on "Track stock" for it in Products.`,
  lowStock: (l) => `Running low: ${l}.`,
  noLowStock: 'Nothing is running low.',
  noStockTracked: 'Stock isn\'t tracked for any product yet. Turn on "Track stock" in Products.',
  confirmRate: (n, f, t, u) => `Change ${n} from ${f} to ${t} rupees a ${u}? New bills will use the new rate.`,
  rateChanged: (n, t, u) => `${n} is now ${t} rupees a ${u}.`,
  changeDue: (g, t, b) => `${g} given for a bill of ${t}. Give back ${b} rupees. Save as a cash bill? Say "yes".`,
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
  priceIs: (n, r, u) => `${n} ${u}కి ${r} రూపాయలు.`,
  priceOnBill: (n, q, u, t, r) => `బిల్లులో ${n} ${q} ${u}, ${t} రూపాయలు. రేటు ${u}కి ${r} రూపాయలు.`,
  priceFor: (n, q, u, t) => `${q} ${u} ${n} ${t} రూపాయలు అవుతుంది. బిల్లులో వేయాలంటే "${q} ${u} ${n}" అనండి.`,
  noRate: (n) => `${n} రేటు ఇంకా సేవ్ కాలేదు. "${n} రేటు 50" అనండి.`,
  topDebtors: (l, t) => `ఎక్కువ బాకీ: ${l}. మొత్తం బాకీ ${t} రూపాయలు.`,
  noDebtors: 'ఎవరికీ బాకీ లేదు.',
  topProducts: (l) => `గత 30 రోజుల్లో ఎక్కువగా అమ్ముడైనవి: ${l}.`,
  noSales: 'గత 30 రోజుల్లో అమ్మకాలు లేవు.',
  stockLeft: (n, q, u) => `${n} ${q} ${u} స్టాక్ ఉంది.`,
  stockNotTracked: (n) => `${n} స్టాక్ లెక్క పెట్టడం లేదు. Productsలో "Track stock" ఆన్ చేయండి.`,
  lowStock: (l) => `స్టాక్ తక్కువ: ${l}.`,
  noLowStock: 'అన్నిటి స్టాక్ సరిపోతుంది.',
  noStockTracked: 'ఇంకా ఏ వస్తువు స్టాక్ లెక్క పెట్టడం లేదు. Productsలో "Track stock" ఆన్ చేయండి.',
  confirmRate: (n, f, t, u) => `${n} రేటు ${u}కి ${f} నుంచి ${t} రూపాయలకు మార్చాలా? కొత్త బిల్లులకు కొత్త రేటు.`,
  rateChanged: (n, t, u) => `${n} కొత్త రేటు ${u}కి ${t} రూపాయలు.`,
  changeDue: (g, t, b) => `${g} ఇచ్చారు, బిల్లు ${t}. ${b} రూపాయలు తిరిగి ఇవ్వండి. నగదు బిల్లుగా సేవ్ చేయాలా? "అవును" చెప్పండి.`,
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
  nothingToRepeat: 'திரும்பச் சொல்ல இன்னும் எதுவும் இல்லை.',
  continued: (t, c) => (t === null ? 'சொல்லுங்க. பில் காலியாக உள்ளது.' : `சொல்லுங்க. பில்லில் ${c} பொருட்கள், மொத்தம் ${t} ரூபாய்.`),
  explain: (w) => `நான் செய்தது: ${w}`,
  nothingToExplain: 'விளக்க இன்னும் எதுவும் இல்லை.',
  lastBill: (n, t, m, i) => `கடைசி பில் #${n}: ${t} ரூபாய், ${m}. ${i}.`,
  unsupported: (k) =>
    k === 'send_money'
      ? 'BillFlow பணம் அனுப்பாது. நான் பில், கடன், கணக்கு பார்க்கிறேன். யாராவது பணம் கொடுத்தால் "ரமேஷ் 200 கொடுத்தார்" சொல்லுங்க.'
      : k === 'entertainment'
        ? 'அதை என்னால் செய்ய முடியாது. நான் கடை பில், கடனுக்காக.'
        : k === 'delete_all'
          ? 'எல்லாவற்றையும் குரலில் ஒரே நேரத்தில் நீக்க முடியாது. ஒரு பில்லை ரத்து செய்ய "கடைசி பில் ரத்து" சொல்லுங்க.'
          : 'அதை இன்னும் செய்ய முடியாது. "உதவி" சொன்னால் என்ன செய்ய முடியும் என்று சொல்கிறேன்.',
  confirmRefund: (n, a, m, adv) => `${n}-க்கு ${adv} ரூபாய் முன்பணம் உள்ளது. ${a} ரூபாய் ${m} திருப்பிக் கொடுத்தீர்களா? "ஆமா" சொல்லுங்க.`,
  refundSaved: (n, a, m, left) => `${n}-க்கு ${a} ரூபாய் ${m} திருப்பிக் கொடுத்தது பதிவானது. மீதி முன்பணம் ${left} ரூபாய்.`,
  noAdvance: (n) => `${n}-க்கு முன்பணம் இல்லை; திருப்பிக் கொடுக்க எதுவும் இல்லை.`,
  refundTooMuch: (n, adv) => `${n}-ன் முன்பணம் ${adv} ரூபாய் தான். அதற்கு மேல் பதிவு செய்ய முடியாது.`,
  advanceNote: (n, a) => `${n} கடனை விட ${a} ரூபாய் அதிகம் கொடுத்துள்ளார்: அது முன்பணம்.`,
  rateRemembered: (l) => `புதிய விலை நினைவில் வைத்தேன்: ${l}.`,
  explainAmount: (a, r, u, q) => `${a} ரூபாய் ÷ ${u}க்கு ${r} ரூபாய் = ${q} ${u}.`,
  explainDerived: (t, q, u, r) => `${t} ரூபாய் ÷ ${q} ${u} = ${u}க்கு ${r} ரூபாய். கடையின் விலை மாற்றப்படவில்லை.`,
  paymentBy: (m) => `(${m})`,
  priceIs: (n, r, u) => `${n} ${u}க்கு ${r} ரூபாய்.`,
  priceOnBill: (n, q, u, t, r) => `பில்லில் ${n} ${q} ${u}, ${t} ரூபாய். விலை ${u}க்கு ${r} ரூபாய்.`,
  priceFor: (n, q, u, t) => `${q} ${u} ${n} ${t} ரூபாய் ஆகும். பில்லில் சேர்க்க "${q} ${u} ${n}" சொல்லுங்க.`,
  noRate: (n) => `${n} விலை இன்னும் சேமிக்கப்படவில்லை. "${n} விலை 50" சொல்லுங்க.`,
  topDebtors: (l, t) => `அதிக பாக்கி: ${l}. மொத்த பாக்கி ${t} ரூபாய்.`,
  noDebtors: 'யாருக்கும் பாக்கி இல்லை.',
  topProducts: (l) => `கடந்த 30 நாளில் அதிகம் விற்றவை: ${l}.`,
  noSales: 'கடந்த 30 நாளில் விற்பனை இல்லை.',
  stockLeft: (n, q, u) => `${n} ${q} ${u} இருப்பு உள்ளது.`,
  stockNotTracked: (n) => `${n} இருப்பு கணக்கிடப்படவில்லை. Products-ல் "Track stock" இயக்குங்க.`,
  lowStock: (l) => `இருப்பு குறைவு: ${l}.`,
  noLowStock: 'எல்லா இருப்பும் போதுமானது.',
  noStockTracked: 'எந்த பொருளின் இருப்பும் இன்னும் கணக்கிடப்படவில்லை. Products-ல் "Track stock" இயக்குங்க.',
  confirmRate: (n, f, t, u) => `${n} விலையை ${u}க்கு ${f}-லிருந்து ${t} ரூபாயாக மாற்றவா? புதிய பில்களுக்கு புதிய விலை.`,
  rateChanged: (n, t, u) => `${n} புதிய விலை ${u}க்கு ${t} ரூபாய்.`,
  changeDue: (g, t, b) => `${g} கொடுத்தார், பில் ${t}. ${b} ரூபாய் மீதி கொடுங்க. ரொக்க பில்லாக சேமிக்கவா? "ஆமா" சொல்லுங்க.`,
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
  nothingToRepeat: 'पुन्हा सांगायला अजून काही नाही.',
  continued: (t, c) => (t === null ? 'हो, सांगा. बिल रिकामे आहे.' : `हो, सांगा. बिलात ${c} वस्तू, एकूण ${t} रुपये.`),
  explain: (w) => `मी हे केले: ${w}`,
  nothingToExplain: 'समजावायला अजून काही नाही.',
  lastBill: (n, t, m, i) => `मागचे बिल #${n}: ${t} रुपये, ${m}. ${i}.`,
  unsupported: (k) =>
    k === 'send_money'
      ? 'BillFlow पैसे पाठवत नाही. मी बिल, उधारी आणि हिशोब ठेवतो. कोणी पैसे दिले असतील तर म्हणा "रमेशने 200 दिले".'
      : k === 'entertainment'
        ? 'ते मला करता येत नाही. मी दुकानाच्या बिल आणि उधारीसाठी आहे.'
        : k === 'delete_all'
          ? 'सगळं एकदम आवाजाने हटवता येत नाही. एक बिल रद्द करायला म्हणा "मागचे बिल रद्द करा".'
          : 'ते अजून करता येत नाही. "मदत" म्हणा, मी काय करू शकतो ते सांगतो.',
  confirmRefund: (n, a, m, adv) => `${n} यांचा ${adv} रुपये ॲडव्हान्स आहे. ${a} रुपये ${m} परत दिले? "हो" म्हणा.`,
  refundSaved: (n, a, m, left) => `${n} यांना ${a} रुपये ${m} परत दिल्याची नोंद केली. उरलेला ॲडव्हान्स ${left} रुपये.`,
  noAdvance: (n) => `${n} यांचा ॲडव्हान्स नाही; परत द्यायला काही नाही.`,
  refundTooMuch: (n, adv) => `${n} यांचा ॲडव्हान्स फक्त ${adv} रुपये आहे. त्यापेक्षा जास्त नोंदवता येत नाही.`,
  advanceNote: (n, a) => `${n} यांनी बाकीपेक्षा ${a} रुपये जास्त दिले आहेत: तो त्यांचा ॲडव्हान्स.`,
  rateRemembered: (l) => `नवा दर लक्षात ठेवला: ${l}.`,
  explainAmount: (a, r, u, q) => `${a} रुपये ÷ ${r} रुपये ${u} = ${q} ${u}.`,
  explainDerived: (t, q, u, r) => `${t} रुपये ÷ ${q} ${u} = ${r} रुपये ${u}. दुकानाचा दर बदलला नाही.`,
  paymentBy: (m) => `(${m})`,
  priceIs: (n, r, u) => `${n} ${r} रुपये ${u} आहे.`,
  priceOnBill: (n, q, u, t, r) => `बिलात ${n} ${q} ${u}, ${t} रुपये. दर ${r} रुपये ${u}.`,
  priceFor: (n, q, u, t) => `${q} ${u} ${n} ${t} रुपये होतील. बिलात टाकायला म्हणा "${q} ${u} ${n}".`,
  noRate: (n) => `${n} चा दर अजून जतन केलेला नाही. म्हणा "${n} दर 50".`,
  topDebtors: (l, t) => `सर्वात जास्त बाकी: ${l}. एकूण बाकी ${t} रुपये.`,
  noDebtors: 'कोणाचीही बाकी नाही.',
  topProducts: (l) => `गेल्या 30 दिवसांत सर्वात जास्त विकले: ${l}.`,
  noSales: 'गेल्या 30 दिवसांत विक्री नाही.',
  stockLeft: (n, q, u) => `${n} ${q} ${u} शिल्लक आहे.`,
  stockNotTracked: (n) => `${n} चा स्टॉक मोजला जात नाही. Products मध्ये "Track stock" चालू करा.`,
  lowStock: (l) => `स्टॉक कमी: ${l}.`,
  noLowStock: 'सगळ्यांचा स्टॉक पुरेसा आहे.',
  noStockTracked: 'अजून कोणत्याही वस्तूचा स्टॉक मोजला जात नाही. Products मध्ये "Track stock" चालू करा.',
  confirmRate: (n, f, t, u) => `${n} चा दर ${u} ${f} वरून ${t} रुपये करू? नव्या बिलांना नवा दर लागेल.`,
  rateChanged: (n, t, u) => `${n} चा नवा दर ${t} रुपये ${u}.`,
  changeDue: (g, t, b) => `${g} दिले, बिल ${t}. ${b} रुपये परत द्या. रोख बिल जतन करू? "हो" म्हणा.`,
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
  nothingToRepeat: 'আবার বলার মতো এখনও কিছু নেই।',
  continued: (t, c) => (t === null ? 'হ্যাঁ, বলুন। বিল খালি।' : `হ্যাঁ, বলুন। বিলে ${c}টি জিনিস, মোট ${t} টাকা।`),
  explain: (w) => `আমি যা করেছি: ${w}`,
  nothingToExplain: 'বোঝানোর মতো এখনও কিছু নেই।',
  lastBill: (n, t, m, i) => `শেষ বিল #${n}: ${t} টাকা, ${m}। ${i}।`,
  unsupported: (k) =>
    k === 'send_money'
      ? 'BillFlow টাকা পাঠায় না। আমি বিল, ধার আর হিসাব রাখি। কেউ টাকা দিলে বলুন "রমেশ 200 দিয়েছে"।'
      : k === 'entertainment'
        ? 'ওটা আমি পারি না। আমি দোকানের বিল আর ধারের জন্য।'
        : k === 'delete_all'
          ? 'সব একসাথে কথায় মোছা যায় না। একটা বিল বাতিল করতে বলুন "শেষ বিল বাতিল করুন"।'
          : 'ওটা এখনও পারি না। "সাহায্য" বললে বলব কী কী পারি।',
  confirmRefund: (n, a, m, adv) => `${n}-এর ${adv} টাকা অগ্রিম আছে। ${a} টাকা ${m} ফেরত দিলেন? "হ্যাঁ" বলুন।`,
  refundSaved: (n, a, m, left) => `${n}-কে ${a} টাকা ${m} ফেরত দেওয়া লেখা হল। বাকি অগ্রিম ${left} টাকা।`,
  noAdvance: (n) => `${n}-এর কোনো অগ্রিম নেই; ফেরত দেওয়ার কিছু নেই।`,
  refundTooMuch: (n, adv) => `${n}-এর অগ্রিম মাত্র ${adv} টাকা। এর বেশি লেখা যাবে না।`,
  advanceNote: (n, a) => `${n} বাকির চেয়ে ${a} টাকা বেশি দিয়েছেন: সেটা ওনার অগ্রিম।`,
  rateRemembered: (l) => `নতুন দাম মনে রাখলাম: ${l}।`,
  explainAmount: (a, r, u, q) => `${a} টাকা ÷ ${u} প্রতি ${r} টাকা = ${q} ${u}।`,
  explainDerived: (t, q, u, r) => `${t} টাকা ÷ ${q} ${u} = ${u} প্রতি ${r} টাকা। দোকানের দাম বদলানো হয়নি।`,
  paymentBy: (m) => `(${m})`,
  priceIs: (n, r, u) => `${n} ${u} প্রতি ${r} টাকা।`,
  priceOnBill: (n, q, u, t, r) => `বিলে ${n} ${q} ${u}, ${t} টাকা। দাম ${u} প্রতি ${r} টাকা।`,
  priceFor: (n, q, u, t) => `${q} ${u} ${n} ${t} টাকা হবে। বিলে যোগ করতে বলুন "${q} ${u} ${n}"।`,
  noRate: (n) => `${n}-এর দাম এখনও সেভ নেই। বলুন "${n} দাম 50"।`,
  topDebtors: (l, t) => `সবচেয়ে বেশি বাকি: ${l}। মোট বাকি ${t} টাকা।`,
  noDebtors: 'কারও কোনো বাকি নেই।',
  topProducts: (l) => `গত 30 দিনে সবচেয়ে বেশি বিক্রি: ${l}।`,
  noSales: 'গত 30 দিনে কোনো বিক্রি নেই।',
  stockLeft: (n, q, u) => `${n} ${q} ${u} মজুত আছে।`,
  stockNotTracked: (n) => `${n}-এর মজুত গোনা হচ্ছে না। Products-এ "Track stock" চালু করুন।`,
  lowStock: (l) => `মজুত কম: ${l}।`,
  noLowStock: 'সবকিছুর মজুত ঠিক আছে।',
  noStockTracked: 'এখনও কোনো জিনিসের মজুত গোনা হচ্ছে না। Products-এ "Track stock" চালু করুন।',
  confirmRate: (n, f, t, u) => `${n}-এর দাম ${u} প্রতি ${f} থেকে ${t} টাকা করব? নতুন বিলে নতুন দাম লাগবে।`,
  rateChanged: (n, t, u) => `${n}-এর নতুন দাম ${u} প্রতি ${t} টাকা।`,
  changeDue: (g, t, b) => `${g} দিয়েছেন, বিল ${t}। ${b} টাকা ফেরত দিন। নগদ বিল সেভ করব? "হ্যাঁ" বলুন।`,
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
