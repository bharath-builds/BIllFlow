import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { parseCommand } from '../../src/voice/parser';
import { benchShop } from '../fixtures/understanding/shop';

// Diagnostic: which leftover words make the parser doubt a match (dev and test only).
it('extra words', () => {
  const out: string[] = [];
  for (const split of ['dev', 'test']) {
    const { cases } = JSON.parse(readFileSync(`tests/fixtures/understanding/cases.${split}.json`, 'utf8')) as { cases: { id: string; lang: 'hi'; text: string }[] };
    for (const c of cases) {
      const shop = benchShop(c.lang);
      const cmd = parseCommand(c.text, { lang: c.lang, products: shop.products, customers: shop.customers });
      for (const i of cmd.items ?? []) if (i.match.extra) out.push(`${c.id}\t${i.match.productId}\t[${i.match.extra.join(' ')}]\t${c.text}`);
    }
  }
  writeFileSync('/private/tmp/claude-501/s/666054410983/scratchpad/extras.txt', out.join('\n'));
});
