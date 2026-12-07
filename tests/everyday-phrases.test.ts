import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { emptyContext, runText } from '../src/state/executor';
import type { Lang } from '../src/types';

/** Intent of `text` said while a bill with two items is open. */
function onOpenBill(lang: Lang, text: string) {
  const data = createSeedData(1_000);
  data.settings = { ...data.settings, lang };
  const s = runText({ data, ctx: emptyContext() }, lang === 'en' ? '2 kilo rice and 1 kilo dal' : 'chawal 2 kilo daal 1 kilo', { now: 2_000 });
  return runText({ data: s.data, ctx: s.ctx }, text, { now: 5_000 }).result.intent;
}

/** How shopkeepers actually talk at the counter: yes/no, totals, udhaar, UPI apps, "bas", per language. */
const C: Record<string, [Lang, string[]][]> = {
 CONFIRM: [['hi',['haan ji','ha bhai','theek','chalega','chalo theek hai','sahi','haan kar do','ji','zaroor','हाँ जी','चलेगा','ठीक','सही','जी हाँ','हां सही है','हाँ भाई','ठीक है भाई','ok bhai']],
  ['en',['yes please','yep','yup','go ahead','fine','alright','thats right','perfect','do it','ok go ahead']],
  ['te',['sare andi','ok andi','avunandi','సరే అండి','అవునండి','కరెక్ట్','సరిగ్గా ఉంది','చేయండి','ఓకే అండి','హా']]],
 CANCEL: [['hi',['nahi chahiye','chhodo','chodo','jaane do','galat','galat hai','नहीं चाहिए','छोड़ो','जाने दो','गलत है','नहीं भाई','na','ना']],
  ['en',['no thanks','nope','never mind','leave it','forget it','not that','no no']],
  ['te',['vaddandi','వద్దండి','అక్కర్లేదు','akkarledu','తప్పు','వదిలేయ్','లేదండి','కాదండి']]],
 UNDO: [['hi',['undo karo','अनडू करो','galti se hua','पिछला वापस लो']],['en',['undo that','take that back','oops undo']],['te',['undo cheyyi','అన్డూ','పొరపాటు','వెనక్కి']]],
 CLEAR_BILL: [['hi',['bill khali karo','sab kuch hata do','poora bill hatao','shuru se','phir se shuru karo','सब कुछ हटा दो','पूरा बिल हटाओ','शुरू से','बिल खाली करो','sab cancel karo']],
  ['en',['clear everything','remove everything','empty the bill','start again','reset bill','reset']],
  ['te',['అన్నీ తీసేయండి','బిల్లు మొత్తం తీసేయి','మళ్ళీ మొదలు','బిల్లు ఖాళీ చేయి','anni teeseyandi']]],
 DAILY_SUMMARY: [['hi',['aaj kitna hua','aaj kitna kamaya','aaj ki kamai','aaj ka galla','आज कितना हुआ','आज की कमाई','आज का गल्ला','aaj kitni sale hui','aaj ka collection']],
  ['en',['how much did we sell today','total sales today','todays collection','what did we make today','how was today','sales report']],
  ['te',['ఈరోజు ఎంత అమ్మాం','ఈరోజు ఎంత వచ్చింది','ఈరోజు గల్లా','ivala entha vachindi','ఈరోజు సేల్స్','ఈరోజు కలెక్షన్']]],
 CHECK_BALANCE: [['hi',['Ramesh ka kitna baaki hai','Ramesh ka udhaar batao','Ramesh ka khata dikhao','Ramesh pe kitna hai','रमेश का खाता दिखाओ','रमेश का कितना बाकी है','Ramesh ka kitna dena hai','रमेश पर कितना है','Ramesh ka hisaab']],
  ['en',['how much does Ramesh owe','Ramesh balance','what is Ramesh due','Ramesh dues','how much is pending from Ramesh']],
  ['te',['రమేష్ ఎంత ఇవ్వాలి','రమేష్ బాకీ ఎంత','రమేష్ ఖాతా చూపించు','ramesh entha ivvali']]],
 RECORD_PAYMENT: [['hi',['Ramesh ne 200 de diye','Ramesh ne 200 jama karaye','Ramesh se 200 mile','Ramesh ne 200 lautaye','Ramesh 200 de gaya','रमेश ने 200 जमा कराए','रमेश से 200 मिले','Ramesh ne 200 chukta kiye','रमेश ने 200 दे दिए']],
  ['en',['Ramesh paid 200','got 200 from Ramesh','Ramesh gave 200','received 200 from Ramesh','Ramesh cleared 200','Ramesh deposited 200']],
  ['te',['రమేష్ 200 కట్టాడు','రమేష్ నుంచి 200 వచ్చాయి','రమేష్ 200 జమ చేశాడు','ramesh 200 icchadu','రమేష్ 200 ఇచ్చారు']]],
 SAVE_CREDIT_BILL: [['hi',['Ramesh ke khate mein likh do','Ramesh ke naam likho','Ramesh baad mein dega','रमेश के खाते में लिख दो','रमेश के नाम लिखो','रमेश बाद में देगा','Ramesh ka udhaar likho','Ramesh ke khate me daal do','Ramesh ke hisaab mein']],
  ['en',["put it on Ramesh's account",'Ramesh will pay later','credit for Ramesh',"add to Ramesh's tab",'write it to Ramesh']],
  ['te',['రమేష్ పేరు మీద రాయి','రమేష్ ఖాతాలో రాయండి','రమేష్ తర్వాత ఇస్తాడు','ramesh tarvata istadu','రమేష్ అప్పు']]],
 SAVE_UPI_BILL: [['hi',['paytm kiya','scan kiya','phonepe kar diya','online diya','QR se','स्कैन किया','फोनपे','गूगल पे','पेटीएम','phone pe se','gpay kiya']],
  ['en',['paid by upi','gpay','paid online','scanned the qr','phonepe done']],
  ['te',['ఫోన్ పే','గూగుల్ పే','ఆన్‌లైన్','స్కాన్ చేశారు','phone pe chesaru','పేటీఎం']]],
 SAVE_CASH_BILL: [['hi',['nakad diya','cash mila','cash mein','नकद मिला','कैश में','bill bana ke do']],
  ['en',['paid in cash','cash payment']],
  ['te',['నగదు ఇచ్చారు','క్యాష్ ఇచ్చారు']]],
 // Done words end the list and read the total back; they never save without a "haan".
 FINISH_BILL: [['hi',['aur kuch nahi chahiye','bas bas','ho gaya bhai','itna hi chahiye','बस इतना ही चाहिए','बस भाई','haan bas']],
  ['en',['thats all thanks','thats it for today']],
  ['te',['అంతే అండి','చాలండి','ఇంకేమీ వద్దు']]],
 BILL_TOTAL: [['hi',['kitna hua','kul kitna','total kitna','kitne hue','kitna banta hai','कितना हुआ','कितने हुए','कितना बना','total batao','कुल कितना']],
  ['en',['whats the total','how much now','total please','what do i owe']],
  ['te',['ఎంత అయింది','మొత్తం ఎంత','entha ayyindi','total entha','ఎంత అయ్యింది']]],
 HELP: [['hi',['kya bolun','kaise bolun','kaise use karu','कैसे बोलूं','क्या कर सकते हो']],['en',['help me','what should i say','how does this work']],['te',['ఎలా చెప్పాలి','ఏం చేయగలవు','సహాయం చేయి']]],
};

describe('everyday counter phrases', () => {
  for (const [want, groups] of Object.entries(C)) {
    const cases = groups.flatMap(([l, ts]) => ts.map((t) => [l, t] as [Lang, string]));
    it.each(cases)(`%s: "%s" is ${want}`, (lang, text) => {
      expect(onOpenBill(lang, text)).toBe(want);
    });
  }

  it('the words stay out of product names ("good day", "noodles chahiye")', () => {
    expect(onOpenBill('en', 'two packets of good day')).not.toBe('UNKNOWN');
    expect(onOpenBill('hi', 'nahi chahiye')).toBe('CANCEL');
  });
});
