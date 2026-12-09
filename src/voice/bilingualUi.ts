import type { Lang } from '../types';

export type GreetingKey = 'morning' | 'afternoon' | 'evening';

export interface BilingualUi {
  /** Native-script greeting shown alongside the pack greeting for instant warmth & clarity. */
  nativeGreeting: Record<GreetingKey, string>;
  /** Clear sub-caption below "Tap and speak". */
  voiceCue: string;
  /** Status badge text while idle / listening / processing / speaking. */
  statusReady: string;
  statusListening: string;
  /** Short bilingual labels paired with English labels so both regional & diaspora users follow effortlessly. */
  today: string;
  sales: string;
  cashCollected: string;
  creditSales: string;
  udhaar: string;
  outstanding: string;
  recent: string;
  currentBill: string;
  payable: string;
  cash: string;
  udhaarBtn: string;
  dueTag: string;
  /** Three one-tap sample phrases that run through the real parser. */
  quickCommands: { label: string; command: string }[];
}

const BILINGUAL_UI: Record<Lang, BilingualUi> = {
  hi: {
    nativeGreeting: { morning: 'सुप्रभात', afternoon: 'नमस्ते', evening: 'शुभ संध्या' },
    voiceCue: 'बोलकर बिल बनाएं · हिंदी या Hinglish में बोलें',
    statusReady: 'तैयार · Ready',
    statusListening: 'सुन रहा हूँ · Listening',
    today: 'आज का हिसाब',
    sales: 'कुल बिक्री',
    cashCollected: 'नकद / डिजिटल',
    creditSales: 'उधार बिक्री',
    udhaar: 'उधार खाता',
    outstanding: 'कुल बाकी',
    recent: 'हाल के बिल',
    currentBill: 'चालू बिल',
    payable: 'कुल देय',
    cash: 'नकद',
    udhaarBtn: 'उधार',
    dueTag: 'बाकी',
    quickCommands: [
      { label: 'Daal 2 kilo 180', command: 'Daal 2 kilo 180' },
      { label: 'Aaj kitna bika?', command: 'Aaj kitna bika?' },
      { label: 'Ramesh ka baaki?', command: 'Ramesh ka kitna baaki hai?' },
    ],
  },
  te: {
    nativeGreeting: { morning: 'శుభోదయం', afternoon: 'నమస్తే', evening: 'శుభ సాయంత్రం' },
    voiceCue: 'మాట్లాడి బిల్లు చేయండి · తెలుగు లేదా English లో చెప్పండి',
    statusReady: 'సిద్ధం · Ready',
    statusListening: 'వింటున్నాను · Listening',
    today: 'ఈరోజు లెక్క',
    sales: 'మొత్తం అమ్మకాలు',
    cashCollected: 'నగదు వసూలు',
    creditSales: 'ఖాతా అమ్మకాలు',
    udhaar: 'ఉధార్ ఖాతా',
    outstanding: 'మొత్తం బాకీ',
    recent: 'తాజా బిల్లులు',
    currentBill: 'ప్రస్తుత బిల్లు',
    payable: 'చెల్లించాల్సింది',
    cash: 'నగదు',
    udhaarBtn: 'ఖాతా',
    dueTag: 'బాకీ',
    quickCommands: [
      { label: 'పప్పు 2 కిలో 180', command: 'పప్పు 2 కిలో 180' },
      { label: 'ఈరోజు అమ్మకం?', command: 'ఈరోజు ఎంత అమ్మకం?' },
      { label: 'రమేష్ బాకీ?', command: 'రమేష్ బాకీ ఎంత?' },
    ],
  },
  ta: {
    nativeGreeting: { morning: 'காலை வணக்கம்', afternoon: 'வணக்கம்', evening: 'மாலை வணக்கம்' },
    voiceCue: 'பேசி பில் போடுங்கள் · தமிழ் அல்லது English-ல் சொல்லுங்கள்',
    statusReady: 'தயார் · Ready',
    statusListening: 'கேட்கிறேன் · Listening',
    today: 'இன்றைய கணக்கு',
    sales: 'மொத்த விற்பனை',
    cashCollected: 'பணம் வசூல்',
    creditSales: 'கடன் விற்பனை',
    udhaar: 'உதார் கணக்கு',
    outstanding: 'மொத்த பாக்கி',
    recent: 'சமீபத்திய பில்கள்',
    currentBill: 'நடப்பு பில்',
    payable: 'செலுத்த வேண்டியது',
    cash: 'பணம்',
    udhaarBtn: 'கடன்',
    dueTag: 'பாக்கி',
    quickCommands: [
      { label: 'பருப்பு 2 கிலோ 180', command: 'பருப்பு 2 கிலோ 180' },
      { label: 'Aaj kitna bika?', command: 'Aaj kitna bika?' },
      { label: 'ரமேஷ் பாக்கி?', command: 'ரமேஷ் பாக்கி எவ்வளவு?' },
    ],
  },
  mr: {
    nativeGreeting: { morning: 'सुप्रभात', afternoon: 'नमस्कार', evening: 'शुभ संध्याकाळ' },
    voiceCue: 'बोलून बिल बनवा · मराठी किंवा Hinglish मध्ये बोला',
    statusReady: 'तयार · Ready',
    statusListening: 'ऐकत आहे · Listening',
    today: 'आजचा हिशोब',
    sales: 'एकूण विक्री',
    cashCollected: 'रोख जमा',
    creditSales: 'उधार विक्री',
    udhaar: 'उधार खाते',
    outstanding: 'एकूण बाकी',
    recent: 'अलीकडील बिले',
    currentBill: 'सध्याचे बिल',
    payable: 'एकूण देय',
    cash: 'रोख',
    udhaarBtn: 'उधार',
    dueTag: 'बाकी',
    quickCommands: [
      { label: 'डाळ 2 किलो 180', command: 'डाळ 2 किलो 180' },
      { label: 'आजची विक्री?', command: 'आज किती विक्री झाली?' },
      { label: 'रमेशची बाकी?', command: 'रमेशची बाकी किती?' },
    ],
  },
  bn: {
    nativeGreeting: { morning: 'সুপ্রভাত', afternoon: 'নমস্কার', evening: 'শুভ সন্ধ্যা' },
    voiceCue: 'বলে বিল তৈরি করুন · বাংলা বা English-এ বলুন',
    statusReady: 'প্রস্তুত · Ready',
    statusListening: 'শুনছি · Listening',
    today: 'আজকের হিসাব',
    sales: 'মোট বিক্রি',
    cashCollected: 'নগদ আদায়',
    creditSales: 'বাকি বিক্রি',
    udhaar: 'বাকি খাতা',
    outstanding: 'মোট বাকি',
    recent: 'সাম্প্রতিক বিল',
    currentBill: 'চলতি বিল',
    payable: 'মোট দেয়',
    cash: 'নগদ',
    udhaarBtn: 'বাকি',
    dueTag: 'বাকি',
    quickCommands: [
      { label: 'ডাল ২ কেজি ১৮০', command: 'ডাল 2 কেজি 180' },
      { label: 'Aaj kitna bika?', command: 'Aaj kitna bika?' },
      { label: 'রমেশের বাকি?', command: 'রমেশের কত বাকি?' },
    ],
  },
  en: {
    nativeGreeting: { morning: 'Suprabhat · Good morning', afternoon: 'Namaste · Good afternoon', evening: 'Namaste · Good evening' },
    voiceCue: 'Speak in English, Hindi, or any Indian language — code-mixing works',
    statusReady: 'Voice ready',
    statusListening: 'Listening',
    today: 'Daily summary',
    sales: 'Gross sales',
    cashCollected: 'Cash & instant',
    creditSales: 'On account (udhaar)',
    udhaar: 'Customer khata',
    outstanding: 'Total due',
    recent: 'Latest bills',
    currentBill: 'Active draft',
    payable: 'Amount due',
    cash: 'Cash',
    udhaarBtn: 'Account',
    dueTag: 'Due',
    quickCommands: [
      { label: 'Dal 2 kilo 180', command: 'Dal 2 kilo 180' },
      { label: 'Today sales?', command: "Today's sales?" },
      { label: 'Ramesh balance?', command: "What is Ramesh's balance?" },
    ],
  },
};

export function getBilingualUi(lang: Lang): BilingualUi {
  return BILINGUAL_UI[lang] ?? BILINGUAL_UI.hi;
}
