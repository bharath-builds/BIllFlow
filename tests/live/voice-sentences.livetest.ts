import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { PRODUCT_SEEDS } from '../../src/data/products';
import type { Lang } from '../../src/types';
import { getPack, LANGUAGE_ORDER } from '../../src/voice/languages';
import { toSpeechText } from '../../src/voice/speechText';
import { toSpokenText } from '../../src/voice/spoken';
import { formatQty, spokenAmount } from '../../src/utils/money';

/**
 * Writes services/voice/samples/sentences.json: the sentences every candidate
 * voice reads for the listening comparison. They are the app's real replies,
 * built from the language packs, then turned into spoken words exactly as the
 * app does before speaking (voice/spoken.ts, voice/speechText.ts). So every
 * model reads identical text, and no model sees a digit.
 *
 *   npm run test:live -- voice-sentences
 */
it('writes the sample sentences', () => {
  const name = (id: string, lang: Lang) => {
    const p = PRODUCT_SEEDS.find((x) => x.id === id)!;
    return p.names[lang] ?? p.name;
  };
  const out: Record<string, { id: string; written: string; spoken: string }[]> = {};
  for (const lang of LANGUAGE_ORDER) {
    const { messages: m, unitNames: u } = getPack(lang);
    const rows: [string, string][] = [
      ['item', m.itemAdded(name('p_daal', lang), formatQty(2000), u.kg, spokenAmount(18000))],
      ['half', m.itemAdded(name('p_atta', lang), formatQty(1500), u.kg, spokenAmount(6000))],
      ['total', m.totalIs(spokenAmount(245000))],
      ['credit', m.confirmCredit('Ramesh', spokenAmount(25000), spokenAmount(66500), spokenAmount(91500))],
      ['upi', m.upiSaved(spokenAmount(9950))],
      ['fifteen', m.balance('Sunita', spokenAmount(1500))],
      ['fifty', m.balance('Imran', spokenAmount(5000))],
      ['lakh', m.totalIs(spokenAmount(12500000))],
      ['payment', m.paymentSaved('Ramesh', spokenAmount(50000), spokenAmount(125000))],
    ];
    out[lang] = rows.map(([id, written]) => ({ id, written, spoken: toSpeechText(toSpokenText(written, lang), lang) }));
  }
  writeFileSync('services/voice/samples/sentences.json', JSON.stringify(out, null, 1));
});
