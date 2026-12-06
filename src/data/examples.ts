import type { Lang } from '../types';

/** Rotating "try saying" examples on the home screen, per shop language. */
export const EXAMPLES: Record<Lang, string[]> = {
  hi: ['Daal 2 kilo 180', 'Ramesh ka kitna baaki hai?', '100 cash mila, baaki Ramesh ke khate mein', 'Aaj kitna bika?', 'Aaj UPI mein kitna aaya?', 'Ramesh ne 200 diye'],
  en: ['Rice 5 kg 300', 'How much does Ramesh owe?', '100 paid in cash, rest on Ramesh account', "Today's sales", 'How much UPI today?', 'Ramesh paid 200'],
  te: ['పప్పు 2 కిలో 180', 'రమేష్ ఎంత బాకీ?', '100 నగదు ఇచ్చారు, మిగతా రమేష్ ఖాతాలో', 'ఈరోజు ఎంత అమ్మాం?', 'ఈరోజు UPI ఎంత వచ్చింది?', 'రమేష్ 200 ఇచ్చాడు'],
  ta: ['பருப்பு 2 கிலோ 180', 'ரமேஷ் எவ்வளவு பாக்கி?', 'இன்று எவ்வளவு விற்பனை?', 'ரமேஷ் 200 கொடுத்தார்'],
  mr: ['डाळ 2 किलो 180', 'रमेश चे किती बाकी?', 'आज किती विकले?', 'रमेश ने 200 दिले'],
  bn: ['ডাল 2 কেজি 180', 'রমেশের কত বাকি?', 'আজ কত বিক্রি?', 'রমেশ 200 টাকা দিয়েছে'],
};

/**
 * The guided judge walkthrough. Every step is plain text sent through the
 * real parser and executor — no shortcuts, no hard-coded balances.
 */
export const DEMO_STEPS: { label: string; text: string }[] = [
  { label: 'Speak four items', text: 'Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140' },
  { label: 'Remove sugar', text: 'Cheeni hata do' },
  { label: 'Rice to 6 kg', text: 'Chawal 6 kilo kar do' },
  { label: '₹10 discount', text: 'Das rupaye kam karo' },
  { label: "Put on Ramesh's udhaar", text: 'Ramesh ke khate mein daal do' },
  { label: 'Confirm', text: 'Haan' },
  { label: "Ramesh's balance", text: 'Ramesh ka kitna baaki hai?' },
  { label: '₹200 repayment', text: 'Ramesh ne 200 diye' },
  { label: 'Confirm', text: 'Haan' },
  { label: 'Payment reminder', text: 'Ramesh ko yaad dilao' },
  { label: "Today's summary", text: 'Aaj kitna bika?' },
  { label: 'Next bill', text: 'Tel 1 litre 140, cheeni 1 kilo 45' },
  { label: 'Part cash, rest udhaar', text: '100 cash mila, baaki Sunita ke khate mein' },
  { label: 'Confirm', text: 'Haan' },
  { label: 'UPI today?', text: 'Aaj UPI mein kitna aaya?' },
  { label: 'Total udhaar', text: 'Kul udhaar kitna hai?' },
];
