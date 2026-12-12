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
  // What a first-time visitor asks for at a kirana, so the demo shop sells it instead of asking its rate.
  {
    id: 'p_anda', name: 'Anda', unit: 'piece', rate: 7,
    names: { hi: 'Anda', en: 'Egg', te: 'గుడ్డు', ta: 'முட்டை', mr: 'अंडी', bn: 'ডিম' },
    aliases: ['anda', 'ande', 'egg', 'eggs', 'अंडा', 'अंडे', 'guddu', 'gudlu', 'గుడ్డు', 'గుడ్లు', 'muttai', 'முட்டை', 'andi', 'अंडी', 'dim', 'ডিম'],
  },
  {
    id: 'p_bread', name: 'Bread', unit: 'packet', rate: 40,
    names: { hi: 'Bread', en: 'Bread', te: 'బ్రెడ్', ta: 'பிரெட்', mr: 'ब्रेड', bn: 'পাউরুটি' },
    aliases: ['bread', 'double roti', 'ब्रेड', 'డబల్ రొట్టె', 'బ్రెడ్', 'பிரெட்', 'ब्रेड', 'pauruti', 'পাউরুটি', 'ব্রেড'],
  },
  {
    id: 'p_maggi', name: 'Maggi', unit: 'packet', rate: 14,
    names: { hi: 'Maggi', en: 'Maggi', te: 'మ్యాగీ', ta: 'மேகி', mr: 'मॅगी', bn: 'ম্যাগি' },
    aliases: ['maggi', 'maggie', 'magi', 'noodles', 'मैगी', 'మ్యాగీ', 'మ్యాగి', 'மேகி', 'மேகி நூடுல்ஸ்', 'मॅगी', 'ম্যাগি'],
  },
  {
    id: 'p_parleg', name: 'Parle-G', unit: 'packet', rate: 10,
    names: { hi: 'Parle-G', en: 'Parle-G' },
    aliases: ['parle g', 'parleg', 'parle', 'पारले जी', 'पारले', 'పార్లే జి', 'பார்லே ஜி', 'पारले जी', 'পার্লে জি'],
  },
  {
    id: 'p_ghee', name: 'Ghee', unit: 'l', rate: 650,
    names: { hi: 'Ghee', en: 'Ghee', te: 'నెయ్యి', ta: 'நெய்', mr: 'तूप', bn: 'ঘি' },
    aliases: ['ghee', 'ghi', 'घी', 'neyyi', 'నెయ్యి', 'nei', 'நெய்', 'tup', 'तूप', 'ঘি'],
  },
  {
    id: 'p_dahi', name: 'Dahi', unit: 'packet', rate: 30,
    names: { hi: 'Dahi', en: 'Curd', te: 'పెరుగు', ta: 'தயிர்', mr: 'दही', bn: 'দই' },
    aliases: ['dahi', 'curd', 'curds', 'yogurt', 'दही', 'perugu', 'పెరుగు', 'thayir', 'தயிர்', 'दही', 'doi', 'দই'],
  },
];
