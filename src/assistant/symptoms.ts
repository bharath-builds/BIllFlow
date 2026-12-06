/**
 * Everyday words for complaints and needs, glossed in English for product search.
 * "bukhar ki goli" says nothing a catalogue typed in English contains; with the
 * gloss "fever tablet" the semantic search can find Dolo and Crocin. A gloss only
 * widens the search: it never picks a product, and the model still has to
 * choose from what was found (or ask which).
 */
const GLOSSES: [string[], string][] = [
  [['bukhar', 'bukhaar', 'बुखार', 'jwaram', 'జ్వరం', 'ஜுரம்', 'காய்ச்சல்', 'ताप', 'জ্বর'], 'fever'],
  [['sar dard', 'sir dard', 'sardard', 'सर दर्द', 'सिर दर्द', 'talanoppi', 'తలనొప్పి', 'తలనొప్పికి', 'தலைவலி', 'डोकेदुखी', 'মাথা ব্যথা'], 'headache'],
  [['dard', 'दर्द', 'noppi', 'నొప్పి', 'నొప్పికి', 'வலி', 'दुखणे', 'ব্যথা'], 'pain'],
  [['khansi', 'khaansi', 'खांसी', 'खाँसी', 'daggu', 'దగ్గు', 'இருமல்', 'खोकला', 'কাশি'], 'cough'],
  [['jukaam', 'zukam', 'sardi', 'जुकाम', 'सर्दी', 'jalubu', 'జలుబు', 'சளி', 'सर्दी', 'সর্দি'], 'cold'],
  [['gala', 'गला', 'gontu', 'గొంతు', 'தொண்டை', 'घसा', 'গলা'], 'throat'],
  [['pet', 'पेट', 'kadupu', 'కడుపు', 'வயிறு', 'पोट', 'পেট'], 'stomach'],
  [['gas', 'acidity', 'एसिडिटी', 'jalan', 'जलन', 'మంట'], 'acidity antacid'],
  [['dast', 'loose motion', 'दस्त', 'విరేచనాలు', 'பேதி', 'জুলাপ'], 'loose motion ORS'],
  [['kamzori', 'कमज़ोरी', 'कमजोरी', 'neerasam', 'నీరసం', 'சோர்வு'], 'weakness energy'],
  [['kamar', 'कमर', 'nadumu', 'నడుము', 'இடுப்பு', 'कंबर', 'কোমর'], 'back'],
  [['ghutna', 'ghutne', 'घुटना', 'मोच', 'moch', 'mochu', 'బెణుకు', 'சுளுக்கு'], 'joint sprain'],
  [['chot', 'चोट', 'zakhm', 'ज़ख्म', 'kat gaya', 'gaayam', 'గాయం', 'గాయానికి', 'காயம்', 'जखम', 'আঘাত'], 'wound cut injury'],
  [['khujli', 'खुजली', 'durada', 'దురద', 'அரிப்பு', 'खाज', 'চুলকানি'], 'itching skin'],
  [['phati', 'fati', 'फटी', 'rukhi', 'रूखी', 'పగిలిన'], 'dry cracked skin'],
  [['machhar', 'मच्छर', 'domalu', 'దోమలు', 'கொசு'], 'mosquito'],
  [['goli', 'गोली', 'golia', 'maatra', 'మాత్ర', 'మాత్రలు', 'மாத்திரை', 'गोळी', 'বড়ি'], 'tablet'],
  [['dawai', 'dawa', 'दवाई', 'दवा', 'mandu', 'మందు', 'மருந்து', 'औषध', 'ওষুধ'], 'medicine'],
];

const lower = (s: string) => s.normalize('NFC').toLowerCase();

/** English glosses for the complaints named in `text` ("bukhar ki goli" → "fever tablet"). */
export function symptomGlosses(text: string): string[] {
  const t = ` ${lower(text)} `;
  const out: string[] = [];
  for (const [words, gloss] of GLOSSES) {
    // Romanised words match whole; Indic-script words also as a prefix ("తలనొప్పికి").
    if (words.some((w) => t.includes(` ${lower(w)} `) || (!/^[a-z ]+$/.test(w) && t.includes(` ${lower(w)}`))) && !out.includes(gloss)) out.push(gloss);
  }
  return out;
}
