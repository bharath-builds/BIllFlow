/**
 * Words that point back into the conversation instead of naming something:
 * "wahi" / "same" (the item just talked about), "ek aur" / "another" (one
 * more of it), "last wala" (the bill's last line), "nahi" / "not" (a
 * correction), "unke" / "her" (the customer just talked about), and the words
 * that join two separate requests ("phir", "then").
 *
 * Hindi, English and Telugu are covered in depth; Tamil, Marathi and Bengali
 * have the common forms. Words are matched after normalisation (lower case,
 * NFC), one word at a time.
 */

const set = (...groups: string[][]) => new Set(groups.flat());

/** "the same one": the item last put on the bill. */
export const SAME = set(
  ['wahi', 'vahi', 'wohi', 'yahi', 'isi', 'usi', 'same', 'wahee', 'वही', 'यही', 'इसी', 'उसी', 'सेम'],
  ['same', 'again', 'that', 'it'],
  ['ade', 'adhe', 'adey', 'అదే', 'అదీ', 'దాన్నే'],
  ['அதே', 'அதையே', 'athe', 'adhey'],
  ['तेच', 'तोच', 'तीच', 'tech', 'toch'],
  ['ওইটাই', 'ওটাই', 'সেটাই', 'oitai', 'otai'],
);

/** "one more": add to what is on the bill instead of replacing the quantity. */
export const MORE = set(
  ['dobara', 'phirse', 'दोबारा'],
  ['another', 'more', 'extra', 'additional'],
  ['inko', 'inkoka', 'inkokati', 'inkoti', 'inkonni', 'ఇంకో', 'ఇంకొక', 'ఇంకొకటి', 'ఇంకోటి'],
  ['இன்னொரு', 'இன்னொன்னு', 'இன்னும்', 'innoru', 'innum'],
  ['अजून', 'ajun', 'aankhi', 'आणखी'],
  ['আরেকটা', 'আরও', 'আরো', 'arekta', 'aro'],
);

/** "the last one": the bill's last line. */
export const LAST = set(
  ['last', 'aakhri', 'akhri', 'aakhiri', 'lastwala', 'आखिरी', 'आख़िरी', 'लास्ट'],
  ['last', 'latest', 'previous'],
  ['chivaridi', 'chivari', 'చివరిది', 'చివరి', 'లాస్ట్'],
  ['கடைசி', 'கடைசியா', 'kadaisi'],
  ['शेवटचं', 'शेवटचा', 'शेवटची', 'shevatcha'],
  ['শেষেরটা', 'শেষের', 'শেষ', 'sheshta'],
);

/** "not X, Y" / "X nahi, Y": a correction. */
export const NEGATION = set(
  ['nahi', 'nahin', 'nai', 'mat', 'नहीं', 'नही', 'मत'],
  ['not', 'no', 'instead'],
  ['kaadu', 'kadu', 'vaddu', 'కాదు', 'వద్దు'],
  ['வேண்டாம்', 'இல்ல', 'illa', 'vendam'],
  ['नको', 'नाही', 'nako'],
  ['না', 'na', 'নয়'],
);

/** "his / her / their", "usne / he / అతను": the customer just talked about. */
export const PRONOUNS = set(
  ['unke', 'unka', 'unki', 'unko', 'inke', 'inka', 'inki', 'uske', 'uska', 'uski', 'usko', 'iske', 'iska', 'iski', 'isko',
    'usne', 'isne', 'unhone', 'inhone', 'unne', 'inne', 'usney', 'isney',
    'उनके', 'उनका', 'उनकी', 'उनको', 'इनके', 'इनका', 'इनकी', 'उसके', 'उसका', 'उसकी', 'इसके', 'इसका', 'उसने', 'इसने', 'उन्होंने', 'इन्होंने', 'उन्होने', 'इन्होने'],
  ['his', 'her', 'their', 'them', 'him', 'she', 'he', 'they'],
  ['ayana', 'aame', 'aayana', 'valla', 'atanu', 'athanu', 'aavida', 'vaadu', 'vallu', 'ఆయన', 'ఆమె', 'ఆయనకి', 'ఆమెకి', 'వాళ్ళ', 'వారి', 'అతను', 'అతడు', 'ఆవిడ', 'వాడు', 'వాళ్ళు', 'వారు', 'అతని', 'ఆమెది'],
  ['அவங்க', 'அவர்', 'அவங்களுக்கு', 'அவருக்கு', 'அவன்', 'அவள்', 'அவரு', 'avar', 'avanga', 'avan', 'aval'],
  ['त्यांच्या', 'त्यांचे', 'त्याच्या', 'तिच्या', 'त्याने', 'तिने', 'त्यांनी', 'tyane', 'tine', 'tyanni'],
  ['ওনার', 'তার', 'ওর', 'ওনাকে', 'ও', 'উনি', 'সে', 'তিনি', 'ওনি', 'uni', 'she'],
);

/** "mujhe / mere ko / me / నాకు": the shopkeeper, never a customer's name. */
export const ME_WORDS = set(
  ['mujhe', 'mujhko', 'mere', 'mereko', 'mera', 'meri', 'hume', 'humein', 'hamein', 'humko', 'मुझे', 'मुझको', 'मेरे', 'मेरेको', 'मेरा', 'मेरी', 'हमें', 'हमको'],
  ['me', 'my', 'us', 'i'],
  ['naaku', 'naku', 'maaku', 'నాకు', 'మాకు', 'నా'],
  ['enakku', 'engalukku', 'எனக்கு', 'எங்களுக்கு'],
  ['mala', 'amhala', 'मला', 'आम्हाला'],
  ['amake', 'amader', 'আমাকে', 'আমায়', 'আমাদের'],
);

/** "remove that", "use hata do", "அதை எடுத்துடுங்க": the thing just added. */
export const POINTED = set(
  ['use', 'ise', 'isse', 'usse', 'isko', 'usko', 'woh wala', 'yeh wala', 'उसे', 'इसे', 'इसको', 'उसको'],
  ['that', 'it', 'this', 'that one', 'this one'],
  ['adi', 'adhi', 'danni', 'dhanni', 'అది', 'దాన్ని', 'దీన్ని', 'ఇది'],
  ['அதை', 'அத', 'இதை', 'atha', 'athai', 'அது'],
  ['ते', 'तो', 'ती', 'हे', 'ते पण'],
  ['ওটা', 'ওটাকে', 'এটা', 'এটাকে', 'ota', 'eta'],
);

/** "this bill", "yeh", "ఈ బిల్లు": pointing words, never a customer's name. */
export const DEMONSTRATIVES = set(
  ['yeh', 'ye', 'yah', 'woh', 'wo', 'voh', 'vo', 'is', 'us', 'bill', 'यह', 'ये', 'वह', 'वो', 'बिल'],
  ['this', 'these', 'that', 'those', 'it'],
  ['ee', 'aa', 'ఈ', 'ఆ', 'బిల్లు', 'బిల్'],
  ['இந்த', 'அந்த', 'பில்', 'பில்லை'],
  ['हा', 'हे', 'ते', 'ही'],
  ['এই', 'ওই', 'বিল', 'বিলটা'],
);

/** Words that start a second, separate request in the same sentence. */
export const THEN = [' phir ', ' fir ', ' uske baad ', ' फिर ', ' उसके बाद ', ' then ', ' and then ', ' after that ', ' tarvata ', ' tarvatha ', ' తర్వాత ', ' ఆ తర్వాత ', ' அப்புறம் ', ' appuram ', ' नंतर ', ' मग ', ' mag ', ' तारपर ', ' তারপর ', ' tarpor '];

export interface References {
  same: boolean;
  more: boolean;
  last: boolean;
  negation: boolean;
  pronoun: boolean;
}

/** "ek aur", "aur ek", "one more": two words that together mean another one. */
const MORE_PAIRS = ['ek aur', 'aur ek', 'एक और', 'और एक', 'one more', 'ek or', 'do aur', 'teen aur', 'दो और', 'तीन और', 'two more', 'three more'];

const TAG_NA = new Set(['na', 'ना', 'naa']);
const TAG_BEFORE = new Set(['hai', 'है', 'hain', 'हैं', 'ho', 'हो', 'tha', 'था', 'thi']);

export function references(words: string[]): References {
  const has = (s: Set<string>) => words.some((w) => s.has(w));
  const text = ` ${words.join(' ')} `;
  const more = has(MORE) || MORE_PAIRS.some((p) => text.includes(` ${p} `));
  // "cheeni hai na?": a tag question, not "no".
  const negation = words.some((w, i) => NEGATION.has(w) && !(TAG_NA.has(w) && TAG_BEFORE.has(words[i - 1] ?? '')));
  return { same: has(SAME), more, last: has(LAST), negation, pronoun: has(PRONOUNS) };
}

/** Split "Sunita ka hisaab dikhao phir unke liye ek parle g jodo" into its two requests. */
export function splitRequests(normalized: string): string[] {
  let parts = [` ${normalized} `];
  for (const t of THEN) parts = parts.flatMap((p) => p.split(t));
  return parts.map((p) => p.trim().replace(/^[,.]+|[,.]+$/g, '').trim()).filter(Boolean);
}

/** Words that join two clauses: after a complete question, the second clause is its own request. */
const JOINERS = [' aur ', ' और ', ' and ', ' mariyu ', ' మరియు ', ' ani ', ' आणि ', ' மற்றும் ', ' আর ', ' , ', ', '];

/** "Ayesha ka hisaab batao aur ek dettol jodo" → the question, then the rest (split at the first joiner). */
export function splitAtJoiner(normalized: string): [string, string] | null {
  const text = ` ${normalized} `;
  let at = -1;
  let len = 0;
  for (const j of JOINERS) {
    const i = text.indexOf(j);
    if (i > 0 && (at < 0 || i < at)) [at, len] = [i, j.length];
  }
  if (at < 0) return null;
  const a = text.slice(0, at).trim();
  const b = text.slice(at + len).trim();
  return a && b ? [a, b] : null;
}
