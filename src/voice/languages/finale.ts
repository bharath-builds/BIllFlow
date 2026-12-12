import type { Lang, PaidMethod, ReportMetric, ReportPeriod } from '../../types';
import type { FinaleKeywordGroup } from './types';

/**
 * Words and replies added for the finale: split payments ("100 cash, baaki udhaar"),
 * spoken report questions ("aaj UPI mein kitna aaya"), cancelling the last bill and
 * choosing between customers with the same name.
 *
 * Hindi, English and Telugu are written out in full. Tamil, Marathi and Bengali
 * fall back to English replies; their own words still work through code-mixing.
 */
export const FINALE_KEYWORDS: Partial<Record<Lang, Partial<Record<FinaleKeywordGroup, string[]>>>> = {
  hi: {
    splitRest: ['baaki', 'baki', 'baaki ka', 'baki ka', 'bacha hua', 'bachi', 'bache', 'बाकी', 'बाक़ी', 'बचा हुआ', 'बाकी का'],
    paidNow: ['mila', 'mile', 'mil gaye', 'diya', 'diye', 'de diye', 'diye hain', 'मिला', 'मिले', 'दिया', 'दिए', 'दिये'],
    cancelBill: ['pichla bill cancel', 'pichhla bill cancel', 'last bill cancel', 'bill cancel karo', 'bill cancel kar do', 'pichla bill hatao', 'pichla bill radd', 'bill radd karo', 'पिछला बिल कैंसल', 'पिछला बिल रद्द', 'बिल कैंसल करो', 'बिल रद्द करो'],
    question: ['kitna', 'kitne', 'kitni', 'batao', 'bataiye', 'bolo', 'कितना', 'कितने', 'कितनी', 'बताओ', 'बताइए'],
    periodToday: ['aaj', 'aj', 'आज'],
    periodYesterday: ['kal', 'कल'],
    periodWeek: ['is hafte', 'iss hafte', 'hafte', 'hafta', 'saat din', 'सात दिन', 'इस हफ्ते', 'हफ्ते', 'हफ़्ते', 'सप्ताह'],
    periodMonth: ['is mahine', 'iss mahine', 'mahine', 'mahina', 'इस महीने', 'महीने', 'महीना'],
    metricCash: ['cash', 'nakad', 'nagad', 'galla', 'galle', 'कैश', 'नकद', 'नगद', 'गल्ला', 'गल्ले'],
    metricCredit: ['udhaar', 'udhar', 'udhaari', 'उधार'],
    metricRepay: ['wapas aaya', 'wapas aaye', 'wapas mila', 'vapas aaya', 'vasooli', 'vasuli', 'wasooli', 'jama hua', 'jama hue', 'collection', 'वसूली', 'वापस आया', 'वापस आए', 'जमा हुआ', 'जमा हुए'],
    metricOutstanding: ['kul udhaar', 'kul udhar', 'kul baaki', 'kul baki', 'total udhaar', 'total udhar', 'total baaki', 'total baki', 'sabka baaki', 'sab ka baaki', 'sabka udhaar', 'sab ka udhaar', 'market mein', 'bazaar mein', 'कुल उधार', 'कुल बाकी', 'सबका बाकी', 'सबका उधार', 'बाज़ार में', 'बाजार में'],
    metricBills: ['kitne bill', 'kitni bill', 'bill kitne', 'कितने बिल', 'बिल कितने'],
    metricSales: ['bikri', 'bika', 'bike', 'becha', 'beche', 'sale', 'kamai', 'dhandha', 'बिक्री', 'बिका', 'बेचा', 'कमाई', 'धंधा'],
  },
  en: {
    splitRest: ['rest', 'the rest', 'remaining', 'remainder', 'balance on', 'balance to', 'balance in', 'balance by'],
    paidNow: ['paid', 'received', 'gave', 'got'],
    cancelBill: ['cancel last bill', 'cancel the last bill', 'cancel previous bill', 'cancel that bill', 'void last bill', 'void the last bill', 'last bill cancel', 'delete last bill'],
    question: ['how much', 'how many', 'what', 'tell me', 'show me'],
    periodToday: ['today', 'todays'],
    periodYesterday: ['yesterday', 'yesterdays'],
    periodWeek: ['this week', 'week', 'last 7 days', 'seven days', 'weekly'],
    periodMonth: ['this month', 'month', 'monthly'],
    metricCash: ['cash'],
    metricCredit: ['credit', 'new credit', 'udhaar', 'udhar'],
    metricRepay: ['repayment', 'repayments', 'collected', 'collection', 'collections', 'paid back', 'got back', 'recovered'],
    metricOutstanding: ['total outstanding', 'total credit', 'total pending', 'total dues', 'total udhaar', 'everyone owes', 'all customers owe', 'overall outstanding', 'outstanding total'],
    metricBills: ['how many bills', 'number of bills', 'bill count', 'bills count'],
    metricSales: ['sales', 'sale', 'sold', 'sell', 'revenue', 'business'],
  },
  te: {
    splitRest: ['migatha', 'migata', 'migilindi', 'migilina', 'migilinadi', 'మిగతా', 'మిగతది', 'మిగిలింది', 'మిగిలినది', 'మిగిలిన'],
    paidNow: ['ichcharu', 'icharu', 'ichadu', 'ichindi', 'vachindi', 'vachai', 'ఇచ్చారు', 'ఇచ్చాడు', 'ఇచ్చింది', 'వచ్చింది', 'వచ్చాయి', 'అందింది'],
    cancelBill: ['last bill cancel', 'chivari bill raddu', 'pata bill raddu', 'bill raddu cheyi', 'చివరి బిల్లు రద్దు', 'పాత బిల్లు రద్దు', 'బిల్లు రద్దు చేయి', 'బిల్లు క్యాన్సిల్'],
    question: ['entha', 'enta', 'enni', 'cheppu', 'cheppandi', 'ఎంత', 'ఎన్ని', 'చెప్పు', 'చెప్పండి'],
    periodToday: ['eeroju', 'ee roju', 'ivala', 'ఈరోజు', 'ఈ రోజు', 'ఇవాళ', 'ఇవ్వాళ'],
    periodYesterday: ['ninna', 'నిన్న'],
    periodWeek: ['ee vaaram', 'vaaram', 'ee varam', 'ఈ వారం', 'వారం'],
    periodMonth: ['ee nela', 'nela', 'ఈ నెల', 'నెల'],
    metricCash: ['cash', 'nagadu', 'నగదు', 'క్యాష్'],
    metricCredit: ['appu', 'kotha appu', 'అప్పు', 'కొత్త అప్పు'],
    metricRepay: ['vasulu', 'vasool', 'tirigi vachindi', 'వసూలు', 'తిరిగి వచ్చింది', 'జమ'],
    metricOutstanding: ['mottam baaki', 'motham baaki', 'mottam appu', 'andari baaki', 'మొత్తం బాకీ', 'మొత్తం అప్పు', 'అందరి బాకీ'],
    metricBills: ['enni billulu', 'enni bills', 'ఎన్ని బిల్లులు'],
    metricSales: ['ammakam', 'ammakalu', 'ammindi', 'vyaparam', 'అమ్మకం', 'అమ్మకాలు', 'అమ్మింది', 'వ్యాపారం'],
  },
};

export interface FinaleMessages {
  paidLabel(m: PaidMethod): string;
  /** "₹305 ka bill: ₹100 cash mile, ₹205 Ramesh ke khate mein. Pichla baaki …, naya baaki …. Save karein?" */
  confirmSplit(total: string, paid: string, paidLabel: string, due: string, name: string, prev: string, next: string): string;
  splitCreditSaved(paid: string, paidLabel: string, due: string, name: string, balance: string): string;
  splitPaidSaved(cash: string, upi: string, total: string): string;
  paidTooMuch(total: string): string;
  statedTotalMismatch(said: string, actual: string): string;
  /** Name for a one-line bill made from a spoken amount only ("Ramesh ka bill 305"). */
  quickItem: string;
  chooseCustomer(heard: string, list: string): string;
  /** "Ramesh Kumar, baaki 200" — one option in the which-customer question. */
  customerOption(name: string, note: string, balance: string): string;
  fullSummary(sales: string, bills: number, cash: string, upi: string, credit: string, repaid: string): string;
  report(metric: ReportMetric, period: ReportPeriod, amount: string, count: number): string;
  reportEmpty(metric: ReportMetric, period: ReportPeriod): string;
  noBillToCancel: string;
}

const HI_PERIOD: Record<ReportPeriod, string> = { today: 'Aaj', yesterday: 'Kal', week: 'Pichhle 7 din mein', month: 'Is mahine' };
const EN_PERIOD: Record<ReportPeriod, string> = { today: 'Today', yesterday: 'Yesterday', week: 'In the last 7 days', month: 'This month' };
const TE_PERIOD: Record<ReportPeriod, string> = { today: 'ఈరోజు', yesterday: 'నిన్న', week: 'గత 7 రోజుల్లో', month: 'ఈ నెలలో' };

const hi: FinaleMessages = {
  paidLabel: (m) => (m === 'upi' ? 'UPI' : 'cash'),
  confirmSplit: (t, p, l, d, n, prev, next) => `${t} rupaye ka bill: ${p} rupaye ${l} mile, ${d} rupaye ${n} ke khate mein. Pichla baaki ${prev}, naya baaki ${next} rupaye. Save karein?`,
  splitCreditSaved: (p, l, d, n, b) => `Bill save ho gaya. ${p} rupaye ${l}, ${d} rupaye ${n} ke khate mein. Total baaki ${b} rupaye.`,
  splitPaidSaved: (c, u, t) => `Bill save ho gaya. ${c} rupaye cash aur ${u} rupaye UPI, total ${t} rupaye.`,
  paidTooMuch: (t) => `Bill sirf ${t} rupaye ka hai. Isse zyada payment split mein nahi le sakte.`,
  statedTotalMismatch: (s, a) => `Aapne ${s} rupaye kaha, par bill ${a} rupaye ka hai. Pehle bill theek kijiye.`,
  quickItem: 'Saamaan',
  chooseCustomer: (h, list) => `${h} naam ke ek se zyada customer hain: ${list}. Kaun sa?`,
  customerOption: (n, note, b) => `${n}${note ? ` (${note})` : ''}, baaki ${b}`,
  fullSummary: (s, b, c, u, cr, r) => `Aaj ${s} rupaye ki bikri, ${b} bill. Cash ${c}, UPI ${u}, naya udhaar ${cr}, udhaar wapasi ${r} rupaye.`,
  report: (m, p, a, n) => {
    const P = HI_PERIOD[p];
    switch (m) {
      case 'sales': return `${P} ${a} rupaye ki bikri, ${n} bill.`;
      case 'cash': return `${P} galle mein ${a} rupaye aaye: cash bikri aur udhaar wapasi milakar.`;
      case 'upi': return `${P} UPI se ${a} rupaye aaye, ${n} bill.`;
      case 'credit': return `${P} naya udhaar ${a} rupaye diya, ${n} bill.`;
      case 'repayments': return `${P} udhaar wapasi ${a} rupaye, ${n} entry.`;
      case 'outstanding': return `Sab customers ka kul baaki ${a} rupaye hai.`;
      case 'bills': return `${P} ${n} bill bane, kul ${a} rupaye.`;
    }
  },
  reportEmpty: (m, p) => {
    const label: Record<ReportMetric, string> = { sales: 'bikri', cash: 'cash', upi: 'UPI', credit: 'naya udhaar', repayments: 'udhaar wapasi', outstanding: 'baaki', bills: 'bill' };
    return m === 'outstanding' ? 'Kisi customer ka kuch baaki nahi hai.' : `${HI_PERIOD[p]} koi ${label[m]} record nahi hai.`;
  },
  noBillToCancel: 'Cancel karne ko koi bill nahi hai.',
};

const en: FinaleMessages = {
  paidLabel: (m) => (m === 'upi' ? 'by UPI' : 'in cash'),
  confirmSplit: (t, p, l, d, n, prev, next) => `Bill of ${t} rupees: ${p} rupees paid ${l}, ${d} rupees to ${n}'s account. Previous balance ${prev}, new balance ${next} rupees. Save?`,
  splitCreditSaved: (p, l, d, n, b) => `Bill saved. ${p} rupees paid ${l}, ${d} rupees on ${n}'s account. Total due ${b} rupees.`,
  splitPaidSaved: (c, u, t) => `Bill saved. ${c} rupees cash and ${u} rupees UPI, total ${t} rupees.`,
  paidTooMuch: (t) => `The bill is only ${t} rupees. A split payment cannot be more than that.`,
  statedTotalMismatch: (s, a) => `You said ${s} rupees, but the bill is ${a} rupees. Please fix the bill first.`,
  quickItem: 'Items',
  chooseCustomer: (h, list) => `There is more than one ${h}: ${list}. Which one?`,
  customerOption: (n, note, b) => `${n}${note ? ` (${note})` : ''}, owes ${b}`,
  fullSummary: (s, b, c, u, cr, r) => `Today ${s} rupees in sales, ${b} bills. Cash ${c}, UPI ${u}, new credit ${cr}, repayments ${r} rupees.`,
  report: (m, p, a, n) => {
    const P = EN_PERIOD[p];
    switch (m) {
      case 'sales': return `${P}: ${a} rupees in sales, ${n} bills.`;
      case 'cash': return `${P}: ${a} rupees came in as cash, counting cash sales and repayments.`;
      case 'upi': return `${P}: ${a} rupees received by UPI, ${n} bills.`;
      case 'credit': return `${P}: ${a} rupees of new credit given, ${n} bills.`;
      case 'repayments': return `${P}: ${a} rupees of repayments, ${n} entries.`;
      case 'outstanding': return `Customers owe ${a} rupees in total.`;
      case 'bills': return `${P}: ${n} bills, ${a} rupees in total.`;
    }
  },
  reportEmpty: (m, p) => {
    const label: Record<ReportMetric, string> = { sales: 'sales', cash: 'cash', upi: 'UPI payments', credit: 'new credit', repayments: 'repayments', outstanding: 'dues', bills: 'bills' };
    return m === 'outstanding' ? 'No customer owes anything.' : `${EN_PERIOD[p]}: no ${label[m]} recorded.`;
  },
  noBillToCancel: 'There is no bill to cancel.',
};

const te: FinaleMessages = {
  paidLabel: (m) => (m === 'upi' ? 'UPI లో' : 'నగదుగా'),
  confirmSplit: (t, p, l, d, n, prev, next) => `${t} రూపాయల బిల్లు: ${p} రూపాయలు ${l} అందాయి, ${d} రూపాయలు ${n} ఖాతాలో. పాత బాకీ ${prev}, కొత్త బాకీ ${next} రూపాయలు. సేవ్ చేయనా?`,
  splitCreditSaved: (p, l, d, n, b) => `బిల్లు సేవ్ అయింది. ${p} రూపాయలు ${l}, ${d} రూపాయలు ${n} ఖాతాలో. మొత్తం బాకీ ${b} రూపాయలు.`,
  splitPaidSaved: (c, u, t) => `బిల్లు సేవ్ అయింది. ${c} రూపాయలు నగదు, ${u} రూపాయలు UPI, మొత్తం ${t} రూపాయలు.`,
  paidTooMuch: (t) => `బిల్లు ${t} రూపాయలు మాత్రమే. అంతకంటే ఎక్కువ తీసుకోలేము.`,
  statedTotalMismatch: (s, a) => `మీరు ${s} రూపాయలు అన్నారు, కానీ బిల్లు ${a} రూపాయలు. ముందు బిల్లు సరిచేయండి.`,
  quickItem: 'సరుకులు',
  chooseCustomer: (h, list) => `${h} పేరుతో ఒకరి కంటే ఎక్కువ కస్టమర్లు ఉన్నారు: ${list}. ఎవరు?`,
  customerOption: (n, note, b) => `${n}${note ? ` (${note})` : ''}, బాకీ ${b}`,
  fullSummary: (s, b, c, u, cr, r) => `ఈరోజు అమ్మకం ${s} రూపాయలు, ${b} బిల్లులు. నగదు ${c}, UPI ${u}, కొత్త అప్పు ${cr}, వసూలు ${r} రూపాయలు.`,
  report: (m, p, a, n) => {
    const P = TE_PERIOD[p];
    switch (m) {
      case 'sales': return `${P} అమ్మకం ${a} రూపాయలు, ${n} బిల్లులు.`;
      case 'cash': return `${P} నగదు ${a} రూపాయలు వచ్చింది, అమ్మకం మరియు వసూలు కలిపి.`;
      case 'upi': return `${P} UPI లో ${a} రూపాయలు వచ్చాయి, ${n} బిల్లులు.`;
      case 'credit': return `${P} కొత్త అప్పు ${a} రూపాయలు, ${n} బిల్లులు.`;
      case 'repayments': return `${P} వసూలు ${a} రూపాయలు, ${n} సార్లు.`;
      case 'outstanding': return `కస్టమర్ల మొత్తం బాకీ ${a} రూపాయలు.`;
      case 'bills': return `${P} ${n} బిల్లులు, మొత్తం ${a} రూపాయలు.`;
    }
  },
  reportEmpty: (m, p) => {
    const label: Record<ReportMetric, string> = { sales: 'అమ్మకం', cash: 'నగదు', upi: 'UPI', credit: 'కొత్త అప్పు', repayments: 'వసూలు', outstanding: 'బాకీ', bills: 'బిల్లు' };
    return m === 'outstanding' ? 'ఎవరూ ఏమీ బాకీ లేరు.' : `${TE_PERIOD[p]} ${label[m]} ఏమీ నమోదు కాలేదు.`;
  },
  noBillToCancel: 'రద్దు చేయడానికి బిల్లు లేదు.',
};

const TA_PERIOD: Record<ReportPeriod, string> = { today: 'இன்று', yesterday: 'நேற்று', week: 'கடந்த 7 நாளில்', month: 'இந்த மாதம்' };
const MR_PERIOD: Record<ReportPeriod, string> = { today: 'आज', yesterday: 'काल', week: 'गेल्या 7 दिवसांत', month: 'या महिन्यात' };
const BN_PERIOD: Record<ReportPeriod, string> = { today: 'আজ', yesterday: 'গতকাল', week: 'গত 7 দিনে', month: 'এই মাসে' };

const ta: FinaleMessages = {
  paidLabel: (m) => (m === 'upi' ? 'UPI-யில்' : 'ரொக்கமாக'),
  confirmSplit: (t, p, l, d, n, prev, next) => `${t} ரூபாய் பில்: ${p} ரூபாய் ${l}, ${d} ரூபாய் ${n} கணக்கில். முந்தைய பாக்கி ${prev}, புதிய பாக்கி ${next} ரூபாய். சேமிக்கவா?`,
  splitCreditSaved: (p, l, d, n, b) => `பில் சேமிக்கப்பட்டது. ${p} ரூபாய் ${l}, ${d} ரூபாய் ${n} கணக்கில். மொத்த பாக்கி ${b} ரூபாய்.`,
  splitPaidSaved: (c, u, t) => `பில் சேமிக்கப்பட்டது. ${c} ரூபாய் ரொக்கம், ${u} ரூபாய் UPI, மொத்தம் ${t} ரூபாய்.`,
  paidTooMuch: (t) => `பில் ${t} ரூபாய் தான். அதற்கு மேல் பிரித்து வாங்க முடியாது.`,
  statedTotalMismatch: (s, a) => `நீங்கள் ${s} ரூபாய் சொன்னீர்கள், ஆனால் பில் ${a} ரூபாய். முதலில் பில்லை சரி செய்யுங்கள்.`,
  quickItem: 'பொருட்கள்',
  chooseCustomer: (h, list) => `${h} என்ற பெயரில் பலர் உள்ளனர்: ${list}. யார்?`,
  customerOption: (n, note, b) => `${n}${note ? ` (${note})` : ''}, பாக்கி ${b}`,
  fullSummary: (s, b, c, u, cr, r) => `இன்று விற்பனை ${s} ரூபாய், ${b} பில்கள். ரொக்கம் ${c}, UPI ${u}, புதிய கடன் ${cr}, வசூல் ${r} ரூபாய்.`,
  report: (m, p, a, n) => {
    const P = TA_PERIOD[p];
    switch (m) {
      case 'sales': return `${P} விற்பனை ${a} ரூபாய், ${n} பில்கள்.`;
      case 'cash': return `${P} ரொக்கமாக ${a} ரூபாய் வந்தது, விற்பனையும் வசூலும் சேர்த்து.`;
      case 'upi': return `${P} UPI-யில் ${a} ரூபாய் வந்தது, ${n} பில்கள்.`;
      case 'credit': return `${P} புதிய கடன் ${a} ரூபாய், ${n} பில்கள்.`;
      case 'repayments': return `${P} வசூல் ${a} ரூபாய், ${n} முறை.`;
      case 'outstanding': return `வாடிக்கையாளர்களின் மொத்த பாக்கி ${a} ரூபாய்.`;
      case 'bills': return `${P} ${n} பில்கள், மொத்தம் ${a} ரூபாய்.`;
    }
  },
  reportEmpty: (m, p) => {
    const label: Record<ReportMetric, string> = { sales: 'விற்பனை', cash: 'ரொக்கம்', upi: 'UPI', credit: 'புதிய கடன்', repayments: 'வசூல்', outstanding: 'பாக்கி', bills: 'பில்' };
    return m === 'outstanding' ? 'யாருக்கும் பாக்கி இல்லை.' : `${TA_PERIOD[p]} ${label[m]} எதுவும் பதிவாகவில்லை.`;
  },
  noBillToCancel: 'ரத்து செய்ய பில் இல்லை.',
};

const mr: FinaleMessages = {
  paidLabel: (m) => (m === 'upi' ? 'UPI ने' : 'रोख'),
  confirmSplit: (t, p, l, d, n, prev, next) => `${t} रुपयांचे बिल: ${p} रुपये ${l} मिळाले, ${d} रुपये ${n} च्या खात्यावर. आधीची बाकी ${prev}, नवी बाकी ${next} रुपये. जतन करू?`,
  splitCreditSaved: (p, l, d, n, b) => `बिल जतन केले. ${p} रुपये ${l}, ${d} रुपये ${n} च्या खात्यावर. एकूण बाकी ${b} रुपये.`,
  splitPaidSaved: (c, u, t) => `बिल जतन केले. ${c} रुपये रोख आणि ${u} रुपये UPI, एकूण ${t} रुपये.`,
  paidTooMuch: (t) => `बिल फक्त ${t} रुपयांचे आहे. त्यापेक्षा जास्त विभागून घेता येत नाही.`,
  statedTotalMismatch: (s, a) => `तुम्ही ${s} रुपये म्हणालात, पण बिल ${a} रुपयांचे आहे. आधी बिल दुरुस्त करा.`,
  quickItem: 'सामान',
  chooseCustomer: (h, list) => `${h} नावाचे एकापेक्षा जास्त ग्राहक आहेत: ${list}. कोणते?`,
  customerOption: (n, note, b) => `${n}${note ? ` (${note})` : ''}, बाकी ${b}`,
  fullSummary: (s, b, c, u, cr, r) => `आज ${s} रुपयांची विक्री, ${b} बिले. रोख ${c}, UPI ${u}, नवी उधारी ${cr}, उधारी परत ${r} रुपये.`,
  report: (m, p, a, n) => {
    const P = MR_PERIOD[p];
    switch (m) {
      case 'sales': return `${P} ${a} रुपयांची विक्री, ${n} बिले.`;
      case 'cash': return `${P} रोख ${a} रुपये आले, विक्री आणि उधारी परत मिळून.`;
      case 'upi': return `${P} UPI ने ${a} रुपये आले, ${n} बिले.`;
      case 'credit': return `${P} नवी उधारी ${a} रुपये, ${n} बिले.`;
      case 'repayments': return `${P} उधारी परत ${a} रुपये, ${n} वेळा.`;
      case 'outstanding': return `सर्व ग्राहकांची एकूण बाकी ${a} रुपये.`;
      case 'bills': return `${P} ${n} बिले, एकूण ${a} रुपये.`;
    }
  },
  reportEmpty: (m, p) => {
    const label: Record<ReportMetric, string> = { sales: 'विक्री', cash: 'रोख', upi: 'UPI', credit: 'नवी उधारी', repayments: 'उधारी परत', outstanding: 'बाकी', bills: 'बिल' };
    return m === 'outstanding' ? 'कोणाचीही बाकी नाही.' : `${MR_PERIOD[p]} ${label[m]} नोंदलेली नाही.`;
  },
  noBillToCancel: 'रद्द करायला बिल नाही.',
};

const bn: FinaleMessages = {
  paidLabel: (m) => (m === 'upi' ? 'UPI-তে' : 'নগদে'),
  confirmSplit: (t, p, l, d, n, prev, next) => `${t} টাকার বিল: ${p} টাকা ${l}, ${d} টাকা ${n}-এর খাতায়। আগের বাকি ${prev}, নতুন বাকি ${next} টাকা। সেভ করব?`,
  splitCreditSaved: (p, l, d, n, b) => `বিল সেভ হয়েছে। ${p} টাকা ${l}, ${d} টাকা ${n}-এর খাতায়। মোট বাকি ${b} টাকা।`,
  splitPaidSaved: (c, u, t) => `বিল সেভ হয়েছে। ${c} টাকা নগদ আর ${u} টাকা UPI, মোট ${t} টাকা।`,
  paidTooMuch: (t) => `বিল মাত্র ${t} টাকার। এর বেশি ভাগ করে নেওয়া যায় না।`,
  statedTotalMismatch: (s, a) => `আপনি ${s} টাকা বললেন, কিন্তু বিল ${a} টাকার। আগে বিল ঠিক করুন।`,
  quickItem: 'জিনিস',
  chooseCustomer: (h, list) => `${h} নামে একাধিক খদ্দের আছেন: ${list}। কোনজন?`,
  customerOption: (n, note, b) => `${n}${note ? ` (${note})` : ''}, বাকি ${b}`,
  fullSummary: (s, b, c, u, cr, r) => `আজ ${s} টাকার বিক্রি, ${b}টি বিল। নগদ ${c}, UPI ${u}, নতুন ধার ${cr}, ধার শোধ ${r} টাকা।`,
  report: (m, p, a, n) => {
    const P = BN_PERIOD[p];
    switch (m) {
      case 'sales': return `${P} ${a} টাকার বিক্রি, ${n}টি বিল।`;
      case 'cash': return `${P} নগদে ${a} টাকা এসেছে, বিক্রি আর ধার শোধ মিলিয়ে।`;
      case 'upi': return `${P} UPI-তে ${a} টাকা এসেছে, ${n}টি বিল।`;
      case 'credit': return `${P} নতুন ধার ${a} টাকা, ${n}টি বিল।`;
      case 'repayments': return `${P} ধার শোধ ${a} টাকা, ${n} বার।`;
      case 'outstanding': return `খদ্দেরদের মোট বাকি ${a} টাকা।`;
      case 'bills': return `${P} ${n}টি বিল, মোট ${a} টাকা।`;
    }
  },
  reportEmpty: (m, p) => {
    const label: Record<ReportMetric, string> = { sales: 'বিক্রি', cash: 'নগদ', upi: 'UPI', credit: 'নতুন ধার', repayments: 'ধার শোধ', outstanding: 'বাকি', bills: 'বিল' };
    return m === 'outstanding' ? 'কারও কোনো বাকি নেই।' : `${BN_PERIOD[p]} কোনো ${label[m]} নেই।`;
  },
  noBillToCancel: 'বাতিল করার মতো বিল নেই।',
};

const MESSAGES: Partial<Record<Lang, FinaleMessages>> = { hi, en, te, ta, mr, bn };

export function finaleMessages(lang: Lang): FinaleMessages {
  return MESSAGES[lang] ?? en;
}
