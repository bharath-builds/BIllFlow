import type { Lang } from '../types';

/**
 * Hindi replies are displayed in Hinglish (Latin script) because that is how
 * the brief specifies them and how many shopkeepers read SMS. Hindi voices,
 * however, pronounce Latin text with an English accent ("baaki" → "backy").
 * Before speaking we rewrite the known Hinglish words to Devanagari so the
 * voice pronounces them naturally. Unknown words (names, numbers) pass through.
 */
const HI_DEVANAGARI: Record<string, string> = {
  shunya: 'शून्य', ek: 'एक', do: 'दो', teen: 'तीन', chaar: 'चार', paanch: 'पाँच', chhe: 'छह', saat: 'सात', aath: 'आठ', nau: 'नौ', das: 'दस',
  items: 'आइटम', item: 'आइटम', added: 'जोड़े', total: 'टोटल', rupaye: 'रुपये', ka: 'का', ki: 'की', ke: 'के', ko: 'को', rate: 'रेट', kya: 'क्या',
  hai: 'है', hain: 'हैं', ya: 'या', kaun: 'कौन', sa: 'सा', poora: 'पूरा', theek: 'ठीक', suna: 'सुना', kripya: 'कृपया', confirm: 'कन्फ़र्म',
  karein: 'करें', hata: 'हटा', diya: 'दिया', diye: 'दिए', bill: 'बिल', mein: 'में', nahi: 'नहीं', kar: 'कर', kiye: 'किए', kam: 'कम',
  discount: 'डिस्काउंट', se: 'से', zyada: 'ज़्यादा', ho: 'हो', sakta: 'सकता', saaf: 'साफ़', khaali: 'खाली', pehle: 'पहले', saamaan: 'सामान',
  boliye: 'बोलिए', kis: 'किस', customer: 'कस्टमर', khate: 'खाते', daalein: 'डालें', pichla: 'पिछला', baaki: 'बाकी', naya: 'नया', jode: 'जोड़े',
  cash: 'कैश', save: 'सेव', gaya: 'गया', yeh: 'यह', hi: 'ही', chuka: 'चुका', kuch: 'कुछ', mile: 'मिले', bachega: 'बचेगा', abhi: 'अभी',
  record: 'रिकॉर्ड', hue: 'हुए', the: 'थे', phir: 'फिर', sirf: 'सिर्फ़', received: 'मिल गए', kitne: 'कितने', raqam: 'रकम', naam: 'नाम',
  banayein: 'बनाएँ', ban: 'बन', aaj: 'आज', bikri: 'बिक्री', mila: 'मिला', liye: 'लिए', reminder: 'रिमाइंडर', taiyaar: 'तैयार', badlav: 'बदलाव',
  wapas: 'वापस', liya: 'लिया', lene: 'लेने', reverse: 'रिवर्स', rakha: 'रखा', cancel: 'कैंसल', samajh: 'समझ', aaya: 'आया', aise: 'ऐसे',
  mujhe: 'मुझे', sunai: 'सुनाई', sankhya: 'संख्या', sahi: 'सही', ji: 'जी', main: 'मैं', bana: 'बना', likh: 'लिख', aur: 'और', hisaab: 'हिसाब',
  bata: 'बता', ne: 'ने', kitna: 'कितना', bika: 'बिका', karo: 'करो', daal: 'दाल', chawal: 'चावल', cheeni: 'चीनी', tel: 'तेल', atta: 'आटा',
  chai: 'चाय', patti: 'पत्ती', namak: 'नमक', doodh: 'दूध', biscuit: 'बिस्किट', aloo: 'आलू', pyaaz: 'प्याज़', sabun: 'साबुन', kilo: 'किलो',
  gram: 'ग्राम', litre: 'लीटर', packet: 'पैकेट', piece: 'पीस', dozen: 'दर्जन', meter: 'मीटर', patta: 'पत्ता', jodi: 'जोड़ी', udhaar: 'उधार', ramesh: 'रमेश', sunita: 'सुनीता', imran: 'इमरान',
};

export function toSpeechText(message: string, lang: Lang): string {
  if (lang !== 'hi') return message;
  return message.replace(/[A-Za-z]+/g, (word) => HI_DEVANAGARI[word.toLowerCase()] ?? word);
}
