import type { Lang, Unit } from '../types';

/**
 * Deterministic spoken forms of money and quantities, in each shop language.
 *
 * A voice model (or the device voice) never sees a digit in a reply: amounts
 * are turned into words here, from the integer paise / milli-units the
 * business engine produced, so "₹150" can never be read as "fifteen" or
 * "one five zero". Indian grouping (thousand, lakh, crore) throughout.
 *
 * The number words for hi, mr and bn are irregular below 100 and are listed in
 * full; te and ta are built from tens + units in the combining forms used in
 * everyday speech. Native-speaker review is part of the voice benchmark
 * (docs/ai-engine/MULTILINGUAL_BENCHMARKS.md).
 */

const HI = 'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ');
const MR = 'शून्य एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तीस एकतीस बत्तीस तेहतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस चाळीस एक्केचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस पंचेचाळीस सेहेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास पन्नास एक्कावन्न बावन्न त्रेपन्न चोपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ साठ एकसष्ट बासष्ट त्रेसष्ट चौसष्ट पासष्ट सहासष्ट सदुसष्ट अडुसष्ट एकोणसत्तर सत्तर एक्काहत्तर बाहत्तर त्र्याहत्तर चौऱ्याहत्तर पंच्याहत्तर शहात्तर सत्त्याहत्तर अठ्ठ्याहत्तर एकोणऐंशी ऐंशी एक्याऐंशी ब्याऐंशी त्र्याऐंशी चौऱ्याऐंशी पंच्याऐंशी शहाऐंशी सत्त्याऐंशी अठ्ठ्याऐंशी एकोणनव्वद नव्वद एक्याण्णव ब्याण्णव त्र्याण्णव चौऱ्याण्णव पंच्याण्णव शहाण्णव सत्त्याण्णव अठ्ठ्याण्णव नव्व्याण्णव'.split(' ');
const BN = 'শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চোদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ কুড়ি একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আঠাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টআশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই'.split(' ');

const TE_UNITS = 'సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది'.split(' ');
const TE_TEENS = 'పది పదకొండు పన్నెండు పదమూడు పధ్నాలుగు పదిహేను పదహారు పదిహేడు పద్దెనిమిది పందొమ్మిది'.split(' ');
const TE_TENS = ['', '', 'ఇరవై', 'ముప్పై', 'నలభై', 'యాభై', 'అరవై', 'డెబ్బై', 'ఎనభై', 'తొంభై'];
const TA_UNITS = 'பூஜ்யம் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது'.split(' ');
const TA_TEENS = 'பத்து பதினொன்று பன்னிரண்டு பதிமூன்று பதினான்கு பதினைந்து பதினாறு பதினேழு பதினெட்டு பத்தொன்பது'.split(' ');
const TA_TENS = ['', '', 'இருபது', 'முப்பது', 'நாற்பது', 'ஐம்பது', 'அறுபது', 'எழுபது', 'எண்பது', 'தொண்ணூறு'];
const TA_TENS_JOIN = ['', '', 'இருபத்து', 'முப்பத்து', 'நாற்பத்து', 'ஐம்பத்து', 'அறுபத்து', 'எழுபத்து', 'எண்பத்து', 'தொண்ணூற்று'];
const TA_HUNDREDS = ['', 'நூறு', 'இருநூறு', 'முந்நூறு', 'நானூறு', 'ஐநூறு', 'அறுநூறு', 'எழுநூறு', 'எண்ணூறு', 'தொள்ளாயிரம்'];
const TA_HUNDREDS_JOIN = ['', 'நூற்று', 'இருநூற்று', 'முந்நூற்று', 'நானூற்று', 'ஐநூற்று', 'அறுநூற்று', 'எழுநூற்று', 'எண்ணூற்று', 'தொள்ளாயிரத்து'];
const EN_UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below100(n: number, lang: Lang): string {
  switch (lang) {
    case 'hi': return HI[n];
    case 'mr': return MR[n];
    case 'bn': return BN[n];
    case 'te': return n < 10 ? TE_UNITS[n] : n < 20 ? TE_TEENS[n - 10] : n % 10 ? `${TE_TENS[Math.floor(n / 10)]} ${TE_UNITS[n % 10]}` : TE_TENS[n / 10];
    case 'ta': return n < 10 ? TA_UNITS[n] : n < 20 ? TA_TEENS[n - 10] : n % 10 ? `${TA_TENS_JOIN[Math.floor(n / 10)]} ${TA_UNITS[n % 10]}` : TA_TENS[n / 10];
    // No hyphen: "ninety-nine" was read as "nine to nine" by a Kokoro voice; "ninety nine" was not (2026-12-04).
    case 'en': return n < 20 ? EN_UNITS[n] : n % 10 ? `${EN_TENS[Math.floor(n / 10)]} ${EN_UNITS[n % 10]}` : EN_TENS[n / 10];
  }
}

const TA_THOUSANDS: Record<number, string> = { 2: 'இரண்டாயிர', 3: 'மூவாயிர', 4: 'நாலாயிர', 5: 'ஐயாயிர', 6: 'ஆறாயிர', 7: 'ஏழாயிர', 8: 'எட்டாயிர', 9: 'ஒன்பதாயிர', 10: 'பத்தாயிர' };

/** Scale words: [singular/standalone, followed-by-more] for hundred, thousand, lakh, crore. */
const SCALE: Record<Lang, Record<'h' | 'k' | 'l' | 'c', [string, string]>> = {
  hi: { h: ['सौ', 'सौ'], k: ['हज़ार', 'हज़ार'], l: ['लाख', 'लाख'], c: ['करोड़', 'करोड़'] },
  mr: { h: ['शे', 'शे'], k: ['हजार', 'हजार'], l: ['लाख', 'लाख'], c: ['कोटी', 'कोटी'] },
  bn: { h: ['শো', 'শো'], k: ['হাজার', 'হাজার'], l: ['লাখ', 'লাখ'], c: ['কোটি', 'কোটি'] },
  te: { h: ['వందలు', 'వందల'], k: ['వేలు', 'వేల'], l: ['లక్షలు', 'లక్షల'], c: ['కోట్లు', 'కోట్ల'] },
  ta: { h: ['', ''], k: ['ஆயிரம்', 'ஆயிரத்து'], l: ['லட்சம்', 'லட்சத்து'], c: ['கோடி', 'கோடியே'] },
  en: { h: ['hundred', 'hundred'], k: ['thousand', 'thousand'], l: ['lakh', 'lakh'], c: ['crore', 'crore'] },
};

function hundreds(n: number, lang: Lang, more: boolean): string {
  // n in 1..9 hundreds
  if (lang === 'ta') return more ? TA_HUNDREDS_JOIN[n] : TA_HUNDREDS[n];
  if (lang === 'te') {
    if (n === 1) return more ? 'నూట' : 'వంద';
    return `${below100(n, lang)} ${SCALE.te.h[more ? 1 : 0]}`;
  }
  if (lang === 'mr' && n === 1) return more ? 'एकशे' : 'शंभर'; // शंभर alone, एकशे ऐंशी
  if (lang === 'bn' && n === 1) return 'একশো';
  if (lang === 'mr') return `${below100(n, lang)}${SCALE.mr.h[0]}`; // दोनशे, तीनशे
  if (lang === 'bn') return `${below100(n, lang)}${SCALE.bn.h[0]}`; // দুশো is colloquial; দুইশো is clear
  return `${below100(n, lang)} ${SCALE[lang].h[0]}`;
}

function scaled(n: number, scale: 'k' | 'l' | 'c', lang: Lang, more: boolean): string {
  if (lang === 'te' && n === 1) return { k: more ? 'వెయ్యి' : 'వెయ్యి', l: 'లక్ష', c: 'కోటి' }[scale];
  if (lang === 'ta' && n === 1) return { k: more ? 'ஆயிரத்து' : 'ஆயிரம்', l: more ? 'ஒரு லட்சத்து' : 'ஒரு லட்சம்', c: 'ஒரு கோடி' }[scale];
  // Tamil fuses 2–10 thousand into one word: இரண்டாயிரம், இரண்டாயிரத்து நானூறு.
  if (lang === 'ta' && scale === 'k' && TA_THOUSANDS[n]) return TA_THOUSANDS[n] + (more ? 'த்து' : 'ம்');
  return `${say(n, lang)} ${SCALE[lang][scale][more ? 1 : 0]}`;
}

/** A whole number in words (0 ≤ n < 10^11). */
export function say(n: number, lang: Lang): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`say(${n})`);
  if (n < 100) return below100(n, lang);
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1e3);
  const hundred = Math.floor((n % 1e3) / 100);
  const rest = n % 100;
  if (crore) parts.push(scaled(crore, 'c', lang, n % 1e7 > 0));
  if (lakh) parts.push(scaled(lakh, 'l', lang, n % 1e5 > 0));
  if (thousand) parts.push(scaled(thousand, 'k', lang, n % 1e3 > 0));
  if (hundred) parts.push(hundreds(hundred, lang, rest > 0));
  if (rest) parts.push(lang === 'en' && parts.length ? `and ${below100(rest, lang)}` : below100(rest, lang));
  return parts.join(' ');
}

/** Telugu scale words take their combining form before a noun: రెండు వేలు → రెండు వేల రూపాయలు. */
function joinForm(words: string, lang: Lang): string {
  if (lang !== 'te') return words;
  return words.replace(/(వేలు|వందలు|లక్షలు|కోట్లు)$/, (m) => ({ వేలు: 'వేల', వందలు: 'వందల', లక్షలు: 'లక్షల', కోట్లు: 'కోట్ల' })[m]!);
}

const RUPEE: Record<Lang, [string, string]> = {
  hi: ['रुपया', 'रुपये'], mr: ['रुपया', 'रुपये'], bn: ['টাকা', 'টাকা'], te: ['రూపాయి', 'రూపాయలు'], ta: ['ரூபாய்', 'ரூபாய்'], en: ['rupee', 'rupees'],
};
const PAISE: Record<Lang, string> = { hi: 'पैसे', mr: 'पैसे', bn: 'পয়সা', te: 'పైసలు', ta: 'பைசா', en: 'paise' };
const AND: Partial<Record<Lang, string>> = { hi: 'और', mr: 'आणि', en: 'and' };

/** ₹ amount from paise, e.g. 12_500_000 → "एक लाख पच्चीस हज़ार रुपये"; 9_950 → "निन्यानवे रुपये पचास पैसे". */
export function speakAmount(paise: number, lang: Lang): string {
  if (!Number.isInteger(paise)) throw new RangeError('paise must be an integer');
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  const rupees = r === 0 && p ? '' : `${joinForm(say(r, lang), lang)} ${RUPEE[lang][r === 1 ? 0 : 1]}`;
  const paisa = p ? `${joinForm(say(p, lang), lang)} ${PAISE[lang]}` : '';
  const joined = rupees && paisa ? `${rupees} ${AND[lang] ? AND[lang] + ' ' : ''}${paisa}` : rupees || paisa;
  const minus = { hi: 'माइनस', mr: 'वजा', bn: 'মাইনাস', te: 'మైనస్', ta: 'மைனஸ்', en: 'minus' }[lang];
  return neg ? `${minus} ${joined}` : joined;
}

const UNIT_WORD: Record<Lang, Record<Unit, [string, string]>> = {
  hi: { kg: ['किलो', 'किलो'], g: ['ग्राम', 'ग्राम'], l: ['लीटर', 'लीटर'], ml: ['मिलीलीटर', 'मिलीलीटर'], piece: ['पीस', 'पीस'], packet: ['पैकेट', 'पैकेट'], dozen: ['दर्जन', 'दर्जन'], metre: ['मीटर', 'मीटर'], strip: ['पत्ता', 'पत्ते'], pair: ['जोड़ी', 'जोड़ी'] },
  mr: { kg: ['किलो', 'किलो'], g: ['ग्रॅम', 'ग्रॅम'], l: ['लिटर', 'लिटर'], ml: ['मिलिलिटर', 'मिलिलिटर'], piece: ['नग', 'नग'], packet: ['पाकीट', 'पाकिटे'], dozen: ['डझन', 'डझन'], metre: ['मीटर', 'मीटर'], strip: ['स्ट्रिप', 'स्ट्रिप'], pair: ['जोडी', 'जोड्या'] },
  bn: { kg: ['কেজি', 'কেজি'], g: ['গ্রাম', 'গ্রাম'], l: ['লিটার', 'লিটার'], ml: ['মিলিলিটার', 'মিলিলিটার'], piece: ['পিস', 'পিস'], packet: ['প্যাকেট', 'প্যাকেট'], dozen: ['ডজন', 'ডজন'], metre: ['মিটার', 'মিটার'], strip: ['স্ট্রিপ', 'স্ট্রিপ'], pair: ['জোড়া', 'জোড়া'] },
  te: { kg: ['కిలో', 'కిలోలు'], g: ['గ్రాము', 'గ్రాములు'], l: ['లీటరు', 'లీటర్లు'], ml: ['మిల్లీలీటరు', 'మిల్లీలీటర్లు'], piece: ['ముక్క', 'ముక్కలు'], packet: ['ప్యాకెట్', 'ప్యాకెట్లు'], dozen: ['డజను', 'డజన్లు'], metre: ['మీటరు', 'మీటర్లు'], strip: ['స్ట్రిప్', 'స్ట్రిప్లు'], pair: ['జత', 'జతలు'] },
  ta: { kg: ['கிலோ', 'கிலோ'], g: ['கிராம்', 'கிராம்'], l: ['லிட்டர்', 'லிட்டர்'], ml: ['மில்லிலிட்டர்', 'மில்லிலிட்டர்'], piece: ['பீஸ்', 'பீஸ்'], packet: ['பாக்கெட்', 'பாக்கெட்'], dozen: ['டஜன்', 'டஜன்'], metre: ['மீட்டர்', 'மீட்டர்'], strip: ['ஸ்ட்ரிப்', 'ஸ்ட்ரிப்'], pair: ['ஜோடி', 'ஜோடி'] },
  en: { kg: ['kilo', 'kilos'], g: ['gram', 'grams'], l: ['litre', 'litres'], ml: ['millilitre', 'millilitres'], piece: ['piece', 'pieces'], packet: ['packet', 'packets'], dozen: ['dozen', 'dozen'], metre: ['metre', 'metres'], strip: ['strip', 'strips'], pair: ['pair', 'pairs'] },
};

/** "and a half" forms that people actually say: 1.5 → डेढ़ / ఒకటిన్నర / ஒன்றரை. Returns null when there is none. */
function half(whole: number, lang: Lang): string | null {
  switch (lang) {
    case 'hi': return whole === 0 ? 'आधा' : whole === 1 ? 'डेढ़' : whole === 2 ? 'ढाई' : `साढ़े ${say(whole, lang)}`;
    case 'mr': return whole === 0 ? 'अर्धा' : whole === 1 ? 'दीड' : whole === 2 ? 'अडीच' : `साडे ${say(whole, lang)}`;
    case 'bn': return whole === 0 ? 'আধা' : whole === 1 ? 'দেড়' : whole === 2 ? 'আড়াই' : `সাড়ে ${say(whole, lang)}`;
    case 'te': {
      if (whole === 0) return 'అర';
      if (whole > 9) return null;
      return 'ఒకటిన్నర రెండున్నర మూడున్నర నాలుగున్నర ఐదున్నర ఆరున్నర ఏడున్నర ఎనిమిదిన్నర తొమ్మిదిన్నర'.split(' ')[whole - 1];
    }
    case 'ta': {
      if (whole === 0) return 'அரை';
      if (whole > 9) return null;
      return 'ஒன்றரை இரண்டரை மூன்றரை நான்கரை ஐந்தரை ஆறரை ஏழரை எட்டரை ஒன்பதரை'.split(' ')[whole - 1];
    }
    case 'en': return whole === 0 ? 'half a' : `${say(whole, lang)} and a half`;
  }
}

/** A quantity from milli-units, e.g. 1500 kg → "डेढ़ किलो"; 1250 kg → "एक किलो दो सौ पचास ग्राम"; 750 ml → "सात सौ पचास मिलीलीटर". */
export function speakQty(milli: number, unit: Unit, lang: Lang): string {
  const words = UNIT_WORD[lang];
  const whole = Math.floor(milli / 1000);
  const frac = milli % 1000;
  const w = (n: number, u: Unit) => `${joinForm(say(n, lang), lang)} ${words[u][n === 1 ? 0 : 1]}`;
  if (frac === 0) return w(whole, unit);
  if (frac === 500) {
    const h = half(whole, lang);
    if (h) return lang === 'en' && whole === 0 ? `${h} ${words[unit][0]}` : `${h} ${words[unit][lang === 'en' ? 1 : whole >= 1 ? 1 : 0]}`;
  }
  // kilo + grams, litre + millilitres: how weights are read out at a counter.
  const sub: Partial<Record<Unit, Unit>> = { kg: 'g', l: 'ml' };
  const small = sub[unit];
  if (small) return whole ? `${w(whole, unit)} ${w(frac, small)}` : w(frac, small);
  // Countable units with a fraction (rare): say the decimal digit by digit after "point".
  const point = { hi: 'दशमलव', mr: 'दशांश', bn: 'দশমিক', te: 'పాయింట్', ta: 'புள்ளி', en: 'point' }[lang];
  const digits = String(frac).padStart(3, '0').replace(/0+$/, '').split('').map((d) => say(+d, lang)).join(' ');
  return `${say(whole, lang)} ${point} ${digits} ${words[unit][1]}`;
}

const UNIT_ALIASES: Record<string, Unit> = { kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', l: 'l', ltr: 'l', litre: 'l', litres: 'l', ml: 'ml', pc: 'piece', pcs: 'piece', piece: 'piece', pieces: 'piece', pkt: 'packet', packet: 'packet', packets: 'packet', dozen: 'dozen', m: 'metre', metre: 'metre', metres: 'metre', meter: 'metre', strip: 'strip', strips: 'strip', pair: 'pair', pairs: 'pair' };
// Unit words in every script, as the language packs write them in replies ("1.5 కిలో").
for (const words of Object.values(UNIT_WORD)) for (const [u, forms] of Object.entries(words)) for (const f of forms) UNIT_ALIASES[f.toLowerCase()] ??= u as Unit;
for (const [f, u] of [['లీటర్', 'l'], ['డజన్', 'dozen'], ['துண்டு', 'piece'], ['ग्राम', 'g']] as const) UNIT_ALIASES[f] ??= u;
const UNIT_RE = new RegExp(
  `(\\d+(?:\\.\\d+)?)\\s?(${Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{M}])`,
  'giu',
);

/**
 * Rewrite a finished reply for the voice: "₹1,25,000" / "₹99.50" become words,
 * "2 kg" / "1.5 kg" / "750 ml" become spoken quantities, any other bare number
 * becomes words. Text that is not a number passes through unchanged.
 */
/** English letter names as each language's voice says them: "UPI" → यू पी आई, యూ పీ ఐ. */
const LETTERS: Record<Lang, string> = {
  hi: 'ए बी सी डी ई एफ़ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई ज़ेड',
  mr: 'ए बी सी डी ई एफ जी एच आय जे के एल एम एन ओ पी क्यू आर एस टी यू व्ही डब्ल्यू एक्स वाय झेड',
  te: 'ఏ బీ సీ డీ ఈ ఎఫ్ జీ హెచ్ ఐ జే కే ఎల్ ఎం ఎన్ ఓ పీ క్యూ ఆర్ ఎస్ టీ యూ వీ డబ్ల్యూ ఎక్స్ వై జెడ్',
  ta: 'ஏ பி சி டி இ எஃப் ஜி ஹெச் ஐ ஜே கே எல் எம் என் ஓ பி க்யூ ஆர் எஸ் டி யு வி டபிள்யூ எக்ஸ் வை இசட்',
  bn: 'এ বি সি ডি ই এফ জি এইচ আই জে কে এল এম এন ও পি কিউ আর এস টি ইউ ভি ডাব্লিউ এক্স ওয়াই জেড',
  en: 'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z',
};
/**
 * Abbreviations replies use, spelled letter by letter: a voice reads Latin "UPI" as the word "upi".
 * A fixed list, so a product name the shop typed in capitals ("LUX") is never spelled out.
 */
const SPELLED = /(?<![\p{L}\p{M}])(UPI|ORS|GST|SMS|QR|ID|XXXL|XXL|XL|XS|A(?=\s?4\b))(?![\p{L}\p{M}])/gu;
export function spellAbbreviations(text: string, lang: Lang): string {
  const names = LETTERS[lang].split(' ');
  return text.replace(SPELLED, (m) => m.split('').map((c) => names[c.charCodeAt(0) - 65]).join(' ') + (m === 'A' ? ' ' : ''));
}

export function toSpokenText(text: string, lang: Lang): string {
  let out = spellAbbreviations(text, lang).replace(/₹\s?(\d[\d,]*)(?:\.(\d{1,2}))?/g, (_m, r: string, p?: string) => {
    const rupees = Number(r.replace(/,/g, ''));
    const paise = p ? Number(p.padEnd(2, '0')) : 0;
    return speakAmount(rupees * 100 + paise, lang);
  });
  // Diaspora currency prefixes ($12.50, £9.99, S$18.50, C$24, A$19, AED 45).
  out = out.replace(/(?:(AED)\s?|(S\$|C\$|A\$|\$|£)\s?)(\d[\d,]*)(?:\.(\d{1,2}))?/gi, (_m, aed: string | undefined, sym: string | undefined, w: string, f?: string) => {
    const major = Number(w.replace(/,/g, ''));
    const minor = f ? Number(f.padEnd(2, '0')) : 0;
    const tag = aed ? 'dirhams' : sym === '£' ? 'pounds' : 'dollars';
    const sub = sym === '£' ? 'pence' : aed ? 'fils' : 'cents';
    if (!minor) return `${say(major, lang)} ${tag}`;
    if (!major) return `${say(minor, lang)} ${sub}`;
    return `${say(major, lang)} ${tag} ${say(minor, lang)} ${sub}`;
  });
  // "180 rupaye", "665.50 రూపాయలు": the amount in words already carries the currency word.
  out = out.replace(/(\d[\d,]*)(?:\.(\d{1,2}))?\s*(?:rupaye|rupaya|rupees?|rs\.?|रुपये|रुपया|రూపాయలు|రూపాయి|ரூபாய்|টাকা)(?![\p{L}\p{M}])/giu, (_m, r: string, p?: string) =>
    speakAmount(Number(r.replace(/,/g, '')) * 100 + (p ? Number(p.padEnd(2, '0')) : 0), lang));
  out = out.replace(UNIT_RE, (_m, n: string, u: string) => {
    const unit = UNIT_ALIASES[u.toLowerCase()];
    if (!unit) return _m;
    return speakQty(Math.round(Number(n) * 1000), unit, lang);
  });
  const point = { hi: 'दशमलव', mr: 'दशांश', bn: 'দশমিক', te: 'పాయింట్', ta: 'புள்ளி', en: 'point' }[lang];
  out = out.replace(/(\d+)\.(\d+)/g, (_m, w: string, f: string) => `${say(Number(w), lang)} ${point} ${f.split('').map((d) => say(+d, lang)).join(' ')}`);
  out = out.replace(/\d[\d,]*/g, (m) => say(Number(m.replace(/,/g, '')), lang));
  // A sentence that now starts with a number word starts with a capital.
  if (lang === 'en') out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  return out;
}
