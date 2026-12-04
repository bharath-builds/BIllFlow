import { describe, expect, it } from 'vitest';
import { generateAliases } from '../src/domain/aliases';
import { createProduct } from '../src/domain/catalog';
import { createEmptyData } from '../src/data/seed';
import { detectHeaderRow, suggestMapping } from '../src/import/fields';
import { applyImport, planImport } from '../src/import/plan';
import { parseCsv } from '../src/import/read';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { AppData, Lang } from '../src/types';
import { matchProduct } from '../src/voice/parser';

async function shop(lang: Lang, csv: string): Promise<AppData> {
  const data = createEmptyData(1_000, { shopName: 'Shop', lang, speak: false, onboarded: true, demoMode: false });
  const rows = parseCsv(csv);
  const h = detectHeaderRow(rows);
  const plan = planImport(data, rows, h, suggestMapping(rows[h]), 'skip');
  expect(plan.counts.error).toBe(0);
  return (await applyImport(data, plan, 'shop.csv', 1_500)).data;
}

const idOf = (d: AppData, name: string) => d.products.find((p) => p.name === name)!.id;

function say(state: ExecState, ...lines: string[]) {
  let s = state;
  let out = runText(s, lines[0], { now: 2_000 });
  for (const line of lines) {
    out = runText(s, line, { now: 2_000 });
    s = { data: out.data, ctx: out.ctx };
  }
  return { state: s, out };
}

const RICE = 'Name,Price,Unit\nSona Masoori Rice,60,kg\nBasmati Rice,120,kg\n';

describe('regional name generation', () => {
  it('adds everyday names in six languages from the product’s own words', () => {
    const a = generateAliases({ name: 'Toor Dal', names: {}, aliases: [] });
    for (const n of ['pappu', 'పప్పు', 'paruppu', 'பருப்பு', 'दाल', 'ডাল']) expect(a).toContain(n);
    expect(a).not.toContain('toor dal');
    expect(generateAliases({ name: 'Sona Masoori Rice', names: {}, aliases: [] })).toEqual(expect.arrayContaining(['chawal', 'biyyam', 'బియ్యం', 'arisi', 'அரிசி']));
    expect(generateAliases({ name: 'Ponni', names: {}, aliases: ['ponni arisi'] })).toContain('chawal');
    expect(generateAliases({ name: 'Parker Pen', names: {}, aliases: [] })).toEqual([]);
  });
});

describe('product retrieval and clarification', () => {
  it('two products with the same everyday name: asks which one, with the shop’s prices', async () => {
    const data = await shop('hi', RICE);
    const r = say({ data, ctx: emptyContext() }, 'chawal 2 kilo');
    expect(r.out.ctx.pending?.kind).toBe('choose_product');
    expect(r.out.result.message).toBe('Sona Masoori Rice ₹60 ya Basmati Rice ₹120? Kaun sa?');
    expect(r.out.data.draft.items).toHaveLength(0);
  });

  it('the shopkeeper can answer by name, by position or by price', async () => {
    const data = await shop('hi', RICE);
    for (const [reply, total] of [['basmati', 24_000], ['doosra', 24_000], ['pehla', 12_000], ['120', 24_000]] as const) {
      const r = say({ data, ctx: emptyContext() }, 'chawal 2 kilo', reply);
      expect(r.out.data.draft.items, reply).toHaveLength(1);
      expect(r.out.data.draft.items[0].totalPaise, reply).toBe(total);
    }
  });

  it('a generic word that is part of several names asks too ("rice", "tata")', async () => {
    const data = await shop('en', `${RICE}Tata Salt,28,packet\nTata Tea,120,packet\n`);
    expect(say({ data, ctx: emptyContext() }, 'rice 2 kilo').out.ctx.pending?.kind).toBe('choose_product');
    const tata = say({ data, ctx: emptyContext() }, 'tata 1 packet').out;
    const p = tata.ctx.pending;
    expect(p?.kind === 'choose_product' && [...p.options].sort()).toEqual([idOf(data, 'Tata Salt'), idOf(data, 'Tata Tea')].sort());
    expect(tata.result.message).toMatch(/^Tata (Salt ₹28 or Tata Tea ₹120|Tea ₹120 or Tata Salt ₹28)\? Which one\?$/);
  });

  it('a word in only one product’s name bills it directly', async () => {
    const data = await shop('hi', RICE);
    const r = say({ data, ctx: emptyContext() }, 'basmati 2 kilo');
    expect(r.out.data.draft.items[0]).toMatchObject({ productId: idOf(data, 'Basmati Rice'), totalPaise: 24_000 });
    expect(r.out.data.draft.items[0].uncertain).toBeFalsy();
  });

  it('a name the shop typed wins over a generated one', async () => {
    const data = await shop('hi', 'Name,Price,Unit,Other names\nSona Masoori Rice,60,kg,chawal\nBasmati Rice,120,kg,\n');
    const r = say({ data, ctx: emptyContext() }, 'chawal 2 kilo');
    expect(r.out.ctx.pending).toBeNull();
    expect(r.out.data.draft.items[0].productId).toBe(idOf(data, 'Sona Masoori Rice'));
    // Other generated names are still shared and still ask.
    expect(say({ data, ctx: emptyContext() }, 'biyyam 2 kilo').out.ctx.pending?.kind).toBe('choose_product');
  });

  it('native script works the same way (Telugu)', async () => {
    const data = await shop('te', RICE);
    const r = say({ data, ctx: emptyContext() }, 'బియ్యం 2 కిలో');
    expect(r.out.ctx.pending?.kind).toBe('choose_product');
    expect(r.out.result.message).toContain('Sona Masoori Rice ₹60');
  });

  it('offers up to four products and understands "teesra"', async () => {
    const data = await shop('hi', `${RICE}Kolam Rice,55,kg\nIdli Rice,45,kg\nPonni Rice,58,kg\n`);
    const r = say({ data, ctx: emptyContext() }, 'chawal 1 kilo');
    const p = r.out.ctx.pending;
    expect(p?.kind === 'choose_product' && p.options.length).toBe(4);
    const options = p?.kind === 'choose_product' ? p.options : [];
    const third = say({ data, ctx: emptyContext() }, 'chawal 1 kilo', 'teesra').out;
    expect(third.data.draft.items[0].productId).toBe(options[2]);
  });

  it('never silently picks one product for a shared other name', async () => {
    let data = createEmptyData(1_000, { shopName: 'S', lang: 'hi', speak: false, onboarded: true, demoMode: false });
    data = createProduct(data, { name: 'Ghee Amul', unit: 'packet', ratePaise: 30_000, aliases: [] }, 1_000).data;
    data = createProduct(data, { name: 'Ghee Desi', unit: 'kg', ratePaise: 60_000, aliases: [] }, 1_000).data;
    const m = matchProduct(['ghee'], data.products);
    expect([m.productId, ...m.alternatives].sort()).toEqual(data.products.map((p) => p.id).sort());
  });

  it('a longer exact name beats a shorter one inside it', async () => {
    const data = await shop('hi', 'Name,Price,Unit,Other names\nChai Patti,120,packet,chai\nChai Masala,40,packet,\n');
    const m = matchProduct(['chai', 'patti'], data.products);
    expect(m).toMatchObject({ productId: idOf(data, 'Chai Patti'), alternatives: [] });
  });
});

// ------------------------------------------------------------ accuracy measure

/**
 * Retrieval accuracy on a synthetic set of 300 utterances: three shops, three
 * languages, 100 utterances each. Catalogues are built through the real import
 * path. "clarify" cases are names shared by several products; they count as
 * correct only when the assistant asks and offers every product that fits.
 * This is a synthetic, typed-text set; it does not measure speech recognition.
 */
type Expect = string | { clarify: string[] };
interface ShopCase {
  label: string;
  lang: Lang;
  csv: string;
  forms: [string, Expect][];
  templates: ((f: string) => string)[];
}

const SHOPS: ShopCase[] = [
  {
    label: 'Kirana, Telugu',
    lang: 'te',
    csv: `Item,Rate,Unit,Other names
Sona Masoori Rice,60,kg,
Basmati Rice,120,kg,
Toor Dal,140,kg,kandi pappu
Moong Dal,120,kg,pesara pappu
Sunflower Oil,165,piece,
Groundnut Oil,190,piece,palli nune
Tata Salt,28,packet,
Sugar,45,kg,
Wheat Atta,42,kg,
Tea Powder,120,packet,`,
    forms: [
      ['sona masoori', 'Sona Masoori Rice'], ['sona masuri', 'Sona Masoori Rice'], ['basmati', 'Basmati Rice'], ['basmathi', 'Basmati Rice'],
      ['toor dal', 'Toor Dal'], ['kandi pappu', 'Toor Dal'], ['moong dal', 'Moong Dal'], ['pesara pappu', 'Moong Dal'],
      ['sunflower oil', 'Sunflower Oil'], ['palli nune', 'Groundnut Oil'], ['groundnut oil', 'Groundnut Oil'], ['taata salt', 'Tata Salt'],
      ['uppu', 'Tata Salt'], ['ఉప్పు', 'Tata Salt'], ['shugar', 'Sugar'], ['chakkera', 'Sugar'], ['చక్కెర', 'Sugar'], ['aata', 'Wheat Atta'],
      ['tea powder', 'Tea Powder'], ['టీ పొడి', 'Tea Powder'],
      ['biyyam', { clarify: ['Sona Masoori Rice', 'Basmati Rice'] }], ['బియ్యం', { clarify: ['Sona Masoori Rice', 'Basmati Rice'] }],
      ['pappu', { clarify: ['Toor Dal', 'Moong Dal'] }], ['nune', { clarify: ['Sunflower Oil', 'Groundnut Oil'] }],
      ['నూనె', { clarify: ['Sunflower Oil', 'Groundnut Oil'] }],
    ],
    templates: [(f) => `${f} 2 kilo`, (f) => `${f} 3`, (f) => `5 ${f}`, (f) => `${f} 1 kilo ivvandi`],
  },
  {
    label: 'Vegetables, Hindi',
    lang: 'hi',
    csv: `सामान,दाम,इकाई,Other names
Tamatar,40,kg,tomato
Pyaaz,35,kg,onion
Aloo,30,kg,potato
Hari Mirch,80,kg,
Lal Mirch,250,kg,
Dhaniya,10,piece,coriander
Bhindi,60,kg,lady finger
Phool Gobhi,40,piece,cauliflower
Patta Gobhi,30,piece,cabbage
Lauki,40,kg,ghiya
Adrak,200,kg,ginger
Lehsun,300,kg,garlic
Nimbu,5,piece,lemon`,
    forms: [
      ['tamatar', 'Tamatar'], ['tomato', 'Tamatar'], ['टमाटर', 'Tamatar'], ['pyaaz', 'Pyaaz'], ['pyas', 'Pyaaz'], ['प्याज', 'Pyaaz'],
      ['aloo', 'Aloo'], ['aaloo', 'Aloo'], ['आलू', 'Aloo'], ['hari mirch', 'Hari Mirch'], ['lal mirch', 'Lal Mirch'], ['dhania', 'Dhaniya'],
      ['bhindi', 'Bhindi'], ['lady finger', 'Bhindi'], ['phool gobhi', 'Phool Gobhi'], ['cauliflower', 'Phool Gobhi'], ['patta gobhi', 'Patta Gobhi'],
      ['cabbage', 'Patta Gobhi'], ['lauki', 'Lauki'], ['adrak', 'Adrak'], ['lasun', 'Lehsun'], ['garlic', 'Lehsun'], ['nimboo', 'Nimbu'],
      ['mirch', { clarify: ['Hari Mirch', 'Lal Mirch'] }], ['gobhi', { clarify: ['Phool Gobhi', 'Patta Gobhi'] }],
    ],
    templates: [(f) => `${f} 2 kilo`, (f) => `${f} 3`, (f) => `5 ${f}`, (f) => `${f} 1 kilo dena`],
  },
  {
    label: 'Stores, Tamil',
    lang: 'ta',
    csv: `Product Name,Selling Price,Unit,Other names
Ponni Rice,55,kg,
Idli Rice,45,kg,
Urad Dal,130,kg,ulundhu
Gingelly Oil,280,piece,nallennai
Coconut Oil,220,piece,thengai ennai
Aavin Milk,30,packet,
Curd,35,packet,
Eggs,7,piece,
Sugar,45,kg,
Bombay Rava,50,kg,`,
    forms: [
      ['poni', 'Ponni Rice'], ['ponni rice', 'Ponni Rice'], ['idli rice', 'Idli Rice'], ['urad dal', 'Urad Dal'], ['ulundhu', 'Urad Dal'],
      ['ulundu', 'Urad Dal'], ['nallennai', 'Gingelly Oil'], ['gingelly oil', 'Gingelly Oil'], ['coconut oil', 'Coconut Oil'],
      ['thengai ennai', 'Coconut Oil'], ['milk', 'Aavin Milk'], ['paal', 'Aavin Milk'], ['பால்', 'Aavin Milk'], ['kurd', 'Curd'],
      ['thayir', 'Curd'], ['தயிர்', 'Curd'], ['mutta', 'Eggs'], ['முட்டை', 'Eggs'], ['sakkarai', 'Sugar'], ['சர்க்கரை', 'Sugar'],
      ['rava', 'Bombay Rava'], ['ரவை', 'Bombay Rava'],
      ['arisi', { clarify: ['Ponni Rice', 'Idli Rice'] }], ['அரிசி', { clarify: ['Ponni Rice', 'Idli Rice'] }],
      ['ennai', { clarify: ['Gingelly Oil', 'Coconut Oil'] }],
    ],
    templates: [(f) => `${f} 2 kilo`, (f) => `${f} 3`, (f) => `5 ${f}`, (f) => `${f} 1 kilo kodunga`],
  },
];

describe('retrieval accuracy (synthetic set: 300 utterances, 3 shops, 3 languages)', () => {
  it('measures accuracy; never bills a wrong product; every shared name asks', async () => {
    const report: string[] = [];
    const all = { confident: 0, confirmed: 0, wrong: 0, missed: 0, total: 0, clarify: 0, clarifyOk: 0 };
    const notes: string[] = [];
    for (const s of SHOPS) {
      const data = await shop(s.lang, s.csv);
      const c = { confident: 0, confirmed: 0, wrong: 0, missed: 0 };
      let n = 0;
      for (const [form, expected] of s.forms) {
        for (const t of s.templates) {
          const said = t(form);
          const out = runText({ data, ctx: emptyContext() }, said, { now: 2_000 });
          const pending = out.ctx.pending;
          n++;
          if (typeof expected !== 'string') {
            all.clarify++;
            const ok = pending?.kind === 'choose_product' && expected.clarify.every((name) => pending.options.includes(idOf(data, name)));
            if (ok) {
              all.clarifyOk++;
              c.confident++;
            } else {
              c.wrong++;
              notes.push(`WRONG ${s.label}: “${said}” → ${out.result.message}`);
            }
            continue;
          }
          // A product sold per piece said with "kilo" is recognised, then its price for that unit is asked.
          const item = out.data.draft.items[0] ?? (pending?.kind === 'need_rate' ? { productId: pending.item.productId, uncertain: pending.item.uncertain } : undefined);
          const id = item?.productId ?? null;
          if (pending?.kind === 'choose_product') {
            // Asked when it need not have: safe, but slower.
            if (pending.options.includes(idOf(data, expected))) c.confirmed++;
            else c.wrong++;
            notes.push(`ASKED ${s.label}: “${said}” → ${out.result.message}`);
          } else if (id === idOf(data, expected)) {
            if (item!.uncertain) {
              c.confirmed++;
              notes.push(`CONFIRM ${s.label}: “${said}” → right product, asked to confirm`);
            } else c.confident++;
          } else if (id) {
            c.wrong++;
            notes.push(`WRONG ${s.label}: “${said}” → ${out.result.message}`);
          } else {
            c.missed++;
            notes.push(`MISSED ${s.label}: “${said}” → ${out.result.message}`);
          }
        }
      }
      expect(n).toBe(100);
      all.total += n;
      all.confident += c.confident;
      all.confirmed += c.confirmed;
      all.wrong += c.wrong;
      all.missed += c.missed;
      report.push(`${s.label}: ${c.confident} right, ${c.confirmed} right after confirming, ${c.wrong} wrong, ${c.missed} not found (of ${n})`);
    }
    report.push(
      `Overall: ${all.confident}/${all.total} right first time (${((all.confident / all.total) * 100).toFixed(1)}%), ` +
        `${all.confirmed} right after confirming, ${all.wrong} wrong, ${all.missed} not found; shared names asked ${all.clarifyOk}/${all.clarify}`,
    );
    console.log(['Retrieval accuracy (synthetic)', ...report, ...notes].join('\n'));
    expect(all.total).toBe(300);
    expect(all.wrong).toBe(0);
    expect(all.clarifyOk).toBe(all.clarify);
    expect(all.confident / all.total).toBeGreaterThanOrEqual(0.9);
    expect((all.confident + all.confirmed) / all.total).toBeGreaterThanOrEqual(0.98);
  });
});
