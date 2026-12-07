import type { Lang, Unit } from '../types';

export interface ProductSeed {
  id: string;
  name: string;
  names: Partial<Record<Lang, string>>;
  aliases: string[];
  unit: Unit;
  /** Seeded rate in whole rupees per unit. */
  rate: number;
}

/**
 * Twelve everyday kirana products with aliases in all six supported languages,
 * covering native script (what speech recognisers emit) and common
 * romanisations (what people type).
 */
export const PRODUCT_SEEDS: ProductSeed[] = [
  {
    id: 'p_daal', name: 'Daal', unit: 'kg', rate: 90,
    names: { hi: 'Daal', en: 'Dal', te: 'పప్పు', ta: 'பருப்பு', mr: 'डाळ', bn: 'ডাল' },
    aliases: ['daal', 'dal', 'dhal', 'toor dal', 'arhar', 'lentil', 'lentils', 'दाल', 'pappu', 'పప్పు', 'paruppu', 'பருப்பு', 'डाळ', 'dal', 'ডাল'],
  },
  {
    id: 'p_chawal', name: 'Chawal', unit: 'kg', rate: 60,
    names: { hi: 'Chawal', en: 'Rice', te: 'బియ్యం', ta: 'அரிசி', mr: 'तांदूळ', bn: 'চাল' },
    aliases: ['chawal', 'chaawal', 'chaval', 'rice', 'चावल', 'biyyam', 'బియ్యం', 'arisi', 'அரிசி', 'tandul', 'तांदूळ', 'chal', 'চাল'],
  },
  {
    id: 'p_cheeni', name: 'Cheeni', unit: 'kg', rate: 45,
    names: { hi: 'Cheeni', en: 'Sugar', te: 'చక్కెర', ta: 'சர்க்கரை', mr: 'साखर', bn: 'চিনি' },
    aliases: ['cheeni', 'chini', 'shakkar', 'sugar', 'चीनी', 'चिनी', 'शक्कर', 'chakkera', 'చక్కెర', 'sarkarai', 'சர்க்கரை', 'sakhar', 'साखर', 'চিনি'],
  },
  {
    id: 'p_tel', name: 'Tel', unit: 'l', rate: 140,
    names: { hi: 'Tel', en: 'Oil', te: 'నూనె', ta: 'எண்ணெய்', mr: 'तेल', bn: 'তেল' },
    aliases: ['tel', 'tael', 'oil', 'cooking oil', 'तेल', 'noone', 'nune', 'నూనె', 'ennai', 'எண்ணெய்', 'তেল'],
  },
  {
    id: 'p_atta', name: 'Atta', unit: 'kg', rate: 40,
    names: { hi: 'Atta', en: 'Wheat flour', te: 'గోధుమ పిండి', ta: 'கோதுமை மாவு', mr: 'कणीक', bn: 'আটা' },
    aliases: ['atta', 'aata', 'wheat flour', 'flour', 'आटा', 'godhuma pindi', 'గోధుమ పిండి', 'pindi', 'பிண்டி', 'கோதுமை மாவு', 'maavu', 'कणीक', 'गव्हाचे पीठ', 'আটা'],
  },
  {
    id: 'p_chaipatti', name: 'Chai patti', unit: 'packet', rate: 120,
    names: { hi: 'Chai patti', en: 'Tea leaves', te: 'టీ పొడి', ta: 'டீ தூள்', mr: 'चहा पावडर', bn: 'চা পাতা' },
    aliases: ['chai patti', 'chaipatti', 'chai pati', 'tea leaves', 'tea powder', 'chai', 'चाय पत्ती', 'चायपत्ती', 'चाय', 'tea podi', 'టీ పొడి', 'டீ தூள்', 'தேயிலை', 'chaha powder', 'चहा पावडर', 'चहा', 'cha pata', 'চা পাতা', 'চা'],
  },
  {
    id: 'p_namak', name: 'Namak', unit: 'packet', rate: 25,
    names: { hi: 'Namak', en: 'Salt', te: 'ఉప్పు', ta: 'உப்பு', mr: 'मीठ', bn: 'লবণ' },
    aliases: ['namak', 'salt', 'नमक', 'uppu', 'ఉప్పు', 'உப்பு', 'meeth', 'मीठ', 'lobon', 'লবণ', 'nun', 'নুন'],
  },
  {
    id: 'p_doodh', name: 'Doodh', unit: 'l', rate: 60,
    names: { hi: 'Doodh', en: 'Milk', te: 'పాలు', ta: 'பால்', mr: 'दूध', bn: 'দুধ' },
    aliases: ['doodh', 'dudh', 'milk', 'दूध', 'paalu', 'palu', 'పాలు', 'paal', 'பால்', 'দুধ'],
  },
  {
    id: 'p_biscuit', name: 'Biscuit', unit: 'packet', rate: 10,
    names: { hi: 'Biscuit', en: 'Biscuit', te: 'బిస్కెట్', ta: 'பிஸ்கட்', mr: 'बिस्किट', bn: 'বিস্কুট' },
    aliases: ['biscuit', 'biscuits', 'biskut', 'biskit', 'बिस्किट', 'बिस्कुट', 'బిస్కెట్', 'பிஸ்கட்', 'বিস্কুট'],
  },
  {
    id: 'p_aloo', name: 'Aloo', unit: 'kg', rate: 30,
    names: { hi: 'Aloo', en: 'Potato', te: 'బంగాళదుంప', ta: 'உருளைக்கிழங்கு', mr: 'बटाटा', bn: 'আলু' },
    aliases: ['aloo', 'alu', 'potato', 'potatoes', 'आलू', 'bangaladumpa', 'బంగాళదుంప', 'aalugadda', 'urulaikizhangu', 'உருளைக்கிழங்கு', 'urulai', 'batata', 'बटाटा', 'আলু'],
  },
  {
    id: 'p_pyaaz', name: 'Pyaaz', unit: 'kg', rate: 40,
    names: { hi: 'Pyaaz', en: 'Onion', te: 'ఉల్లిపాయ', ta: 'வெங்காயம்', mr: 'कांदा', bn: 'পেঁয়াজ' },
    aliases: ['pyaaz', 'pyaz', 'pyaj', 'kanda', 'onion', 'onions', 'प्याज़', 'प्याज', 'ullipaya', 'ఉల్లిపాయ', 'ఉల్లిపాయలు', 'vengayam', 'வெங்காயம்', 'कांदा', 'peyaj', 'পেঁয়াজ'],
  },
  {
    id: 'p_sabun', name: 'Sabun', unit: 'piece', rate: 35,
    names: { hi: 'Sabun', en: 'Soap', te: 'సబ్బు', ta: 'சோப்பு', mr: 'साबण', bn: 'সাবান' },
    aliases: ['sabun', 'saabun', 'soap', 'साबुन', 'sabbu', 'సబ్బు', 'soppu', 'சோப்பு', 'saban', 'साबण', 'সাবান'],
  },
];

/**
 * Two more demo-shop products for the finale lines "kapde dhone wala powder" (Surf) and
 * "pakode banane wala aata" (Besan). Kept out of PRODUCT_SEEDS on purpose: that list also
 * feeds the alias dictionary, and the dictionary already knows both kinds. Their regional
 * names come from generateAliases, like any product a shop adds itself.
 */
export const DEMO_EXTRA_SEEDS: ProductSeed[] = [
  { id: 'p_surf', name: 'Surf Excel', unit: 'packet', rate: 120, names: { en: 'Surf Excel' }, aliases: [] },
  { id: 'p_besan', name: 'Besan', unit: 'kg', rate: 90, names: { en: 'Gram flour' }, aliases: [] },
];
