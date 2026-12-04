import type { Lang } from '../../src/types';

/**
 * The three synthetic shops of the retrieval accuracy measure (Phase 4):
 * catalogues as CSV, and the ways each product is named.
 */
export type Expect = string | { clarify: string[] };
export interface ShopCase {
  label: string;
  lang: Lang;
  csv: string;
  forms: [string, Expect][];
  templates: ((f: string) => string)[];
}

export const SHOPS: ShopCase[] = [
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

