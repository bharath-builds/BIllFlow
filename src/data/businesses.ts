import type { Business } from '../domain/business';
import type { Lang, ShopCategory } from '../types';
import { DEMO_STEPS as GROCERY_STEPS, EXAMPLES as GROCERY_EXAMPLES } from './examples';
import { DEMO_EXTRA_SEEDS, PRODUCT_SEEDS, type ProductSeed } from './products';

/**
 * One profile per kind of shop: the sample shop Try Demo opens, its price list,
 * a week of past bills, the sentences shown as examples and the guided demo.
 * Every demo step is plain text sent through the real parser and executor;
 * nothing here is a canned answer.
 */
export interface BusinessProfile {
  id: Business;
  /** Shown on the shop-type chips. */
  label: string;
  /** The shop type saved for this business. */
  category: ShopCategory;
  /** Try Demo's prefilled shop details. */
  demoShop: { shopName: string; ownerName: string; address: string; contactPhone: string; contactEmail: string };
  products: ProductSeed[];
  /** Past cash bills: [days ago, [product id, quantity][]]. */
  history: [number, [string, number][]][];
  /** Old udhaar for the three regular customers, in rupees. */
  openings: { ramesh: number; sunita: number; imran: number };
  examples: Record<Lang, string[]>;
  demoSteps: { label: string; text: string }[];
  /** The landing page's "Try it" lines (Hindi, English, Telugu). */
  tryScripts: Record<'hi' | 'en' | 'te', string[]>;
  /** One line on what the assistant understands for this kind of shop. */
  knows: string;
}

const P = (id: string, name: string, unit: ProductSeed['unit'], rate: number, names: ProductSeed['names'], aliases: string[]): ProductSeed => ({ id, name, unit, rate, names, aliases });

// ------------------------------------------------------------------ clothing

const CLOTHING_PRODUCTS: ProductSeed[] = [
  P('c_shirt', 'Shirt', 'piece', 450, { hi: 'Shirt', en: 'Shirt', te: 'చొక్కా', ta: 'சட்டை', mr: 'शर्ट', bn: 'শার্ট' },
    ['shirt', 'shirts', 'kameez', 'शर्ट', 'कमीज़', 'कमीज', 'chokka', 'చొక్కా', 'షర్ట్', 'sattai', 'சட்டை', 'ஷர்ட்', 'শার্ট']),
  P('c_tshirt', 'T-shirt', 'piece', 250, { hi: 'T-shirt', en: 'T-shirt', te: 'టీ షర్ట్', ta: 'டி ஷர்ட்', mr: 'टी शर्ट', bn: 'টি শার্ট' },
    ['t shirt', 'tshirt', 't shirts', 'टी शर्ट', 'टीशर्ट', 'టీ షర్ట్', 'టీషర్ట్', 'டி ஷர்ட்', 'টি শার্ট']),
  P('c_jeans', 'Jeans', 'piece', 900, { hi: 'Jeans', en: 'Jeans', te: 'జీన్స్', ta: 'ஜீன்ஸ்', mr: 'जीन्स', bn: 'জিন্স' },
    ['jeans', 'jean', 'denim', 'जींस', 'जीन्स', 'జీన్స్', 'ஜீன்ஸ்', 'জিন্স']),
  P('c_pant', 'Trouser', 'piece', 700, { hi: 'Pant', en: 'Trouser', te: 'ప్యాంట్', ta: 'பேண்ட்', mr: 'पँट', bn: 'প্যান্ট' },
    ['pant', 'pants', 'trouser', 'trousers', 'patloon', 'पैंट', 'पतलून', 'ప్యాంట్', 'ప్యాంటు', 'பேண்ட்', 'पँट', 'প্যান্ট']),
  P('c_saree', 'Saree', 'piece', 1200, { hi: 'Saree', en: 'Saree', te: 'చీర', ta: 'புடவை', mr: 'साडी', bn: 'শাড়ি' },
    ['saree', 'sari', 'saadi', 'sadi', 'साड़ी', 'साडी', 'सारी', 'cheera', 'చీర', 'చీరలు', 'pudavai', 'புடவை', 'சேலை', 'শাড়ি']),
  P('c_kurta', 'Kurta', 'piece', 600, { hi: 'Kurta', en: 'Kurta', te: 'కుర్తా', ta: 'குர்தா', mr: 'कुर्ता', bn: 'কুর্তা' },
    ['kurta', 'kurtas', 'कुर्ता', 'కుర్తా', 'குர்தா', 'কুর্তা']),
  P('c_kurti', 'Kurti', 'piece', 450, { hi: 'Kurti', en: 'Kurti', te: 'కుర్తీ', ta: 'குர்தி', mr: 'कुर्ती', bn: 'কুর্তি' },
    ['kurti', 'kurtis', 'कुर्ती', 'కుర్తీ', 'குர்தி', 'কুর্তি']),
  P('c_leggings', 'Leggings', 'piece', 250, { hi: 'Leggings', en: 'Leggings', te: 'లెగ్గిన్స్', ta: 'லெக்கின்ஸ்', mr: 'लेगिंग्स', bn: 'লেগিংস' },
    ['leggings', 'legging', 'लेगिंग', 'लेगिंग्स', 'లెగ్గిన్స్', 'லெக்கின்ஸ்', 'লেগিংস']),
  P('c_dupatta', 'Dupatta', 'piece', 300, { hi: 'Dupatta', en: 'Dupatta', te: 'దుపట్టా', ta: 'துப்பட்டா', mr: 'ओढणी', bn: 'ওড়না' },
    ['dupatta', 'chunni', 'odhni', 'दुपट्टा', 'चुन्नी', 'ओढ़नी', 'దుపట్టా', 'துப்பட்டா', 'ओढणी', 'ওড়না']),
  P('c_cotton', 'Cotton cloth', 'metre', 120, { hi: 'Cotton kapda', en: 'Cotton cloth', te: 'కాటన్ బట్ట', ta: 'காட்டன் துணி', mr: 'कॉटन कापड', bn: 'সুতির কাপড়' },
    ['cotton', 'kapda', 'kapada', 'cloth', 'cotton kapda', 'कपड़ा', 'कॉटन', 'कॉटन कपड़ा', 'బట్ట', 'కాటన్', 'thuni', 'துணி', 'காட்டன்', 'कापड', 'কাপড়', 'সুতি']),
  P('c_banian', 'Banian', 'piece', 120, { hi: 'Baniyan', en: 'Vest', te: 'బనియన్', ta: 'பனியன்', mr: 'बनियन', bn: 'গেঞ্জি' },
    ['banian', 'baniyan', 'vest', 'बनियान', 'బనియన్', 'பனியன்', 'बनियन', 'গেঞ্জি']),
  P('c_socks', 'Socks', 'pair', 80, { hi: 'Moze', en: 'Socks', te: 'సాక్స్', ta: 'சாக்ஸ்', mr: 'मोजे', bn: 'মোজা' },
    ['socks', 'sock', 'moze', 'moje', 'मोजे', 'मोज़े', 'सॉक्स', 'సాక్స్', 'சாக்ஸ்', 'মোজা']),
  P('c_towel', 'Towel', 'piece', 200, { hi: 'Tauliya', en: 'Towel', te: 'టవల్', ta: 'டவல்', mr: 'टॉवेल', bn: 'তোয়ালে' },
    ['towel', 'towels', 'tauliya', 'तौलिया', 'టవల్', 'తువ్వాలు', 'டவல்', 'टॉवेल', 'তোয়ালে']),
  P('c_lungi', 'Lungi', 'piece', 250, { hi: 'Lungi', en: 'Lungi', te: 'లుంగీ', ta: 'லுங்கி', mr: 'लुंगी', bn: 'লুঙ্গি' },
    ['lungi', 'लुंगी', 'లుంగీ', 'லுங்கி', 'লুঙ্গি']),
];

// ------------------------------------------------------------------ medical

const MEDICAL_PRODUCTS: ProductSeed[] = [
  P('m_dolo', 'Dolo 650', 'strip', 30, { hi: 'Dolo 650', en: 'Dolo 650', te: 'డోలో 650', ta: 'டோலோ 650', mr: 'डोलो 650', bn: 'ডোলো 650' },
    ['dolo', 'dolo 650', 'डोलो', 'डोलो 650', 'డోలో', 'డోలో 650', 'டோலோ', 'டோலோ 650', 'ডোলো', 'ডোলো 650']),
  P('m_crocin', 'Crocin Advance', 'strip', 25, { hi: 'Crocin', en: 'Crocin Advance', te: 'క్రోసిన్', ta: 'குரோசின்', mr: 'क्रोसिन', bn: 'ক্রোসিন' },
    ['crocin', 'krosin', 'क्रोसिन', 'क्रोसीन', 'క్రోసిన్', 'குரோசின்', 'ক্রোসিন']),
  P('m_combiflam', 'Combiflam', 'strip', 45, { hi: 'Combiflam', en: 'Combiflam', te: 'కాంబిఫ్లామ్', ta: 'காம்பிஃப்ளாம்', mr: 'कॉम्बिफ्लाम', bn: 'কম্বিফ্লাম' },
    ['combiflam', 'kombiflam', 'कॉम्बिफ्लेम', 'कॉम्बिफ्लाम', 'కాంబిఫ్లామ్', 'காம்பிஃப்ளாம்', 'কম্বিফ্লাম']),
  P('m_cetirizine', 'Cetirizine', 'strip', 20, { hi: 'Cetirizine', en: 'Cetirizine', te: 'సెట్రిజిన్', ta: 'செட்ரிசின்', mr: 'सेट्रिझिन', bn: 'সেটিরিজিন' },
    ['cetirizine', 'cetrizine', 'cetzine', 'सेट्रिज़िन', 'सेट्रीजीन', 'సెట్రిజిన్', 'செட்ரிசின்', 'সেটিরিজিন']),
  P('m_pan40', 'Pan 40', 'strip', 120, { hi: 'Pan 40', en: 'Pan 40', te: 'పాన్ 40', ta: 'பான் 40', mr: 'पॅन 40', bn: 'প্যান 40' },
    ['pan 40', 'pantop', 'pantoprazole', 'पैन 40', 'पेन 40', 'పాన్ 40', 'பான் 40', 'पॅन 40', 'প্যান 40']),
  P('m_eno', 'Eno', 'packet', 10, { hi: 'Eno', en: 'Eno', te: 'ఈనో', ta: 'ஈனோ', mr: 'इनो', bn: 'ইনো' },
    ['eno', 'ईनो', 'इनो', 'ఈనో', 'ஈனோ', 'ইনো']),
  P('m_benadryl', 'Benadryl Cough Syrup', 'piece', 110, { hi: 'Benadryl', en: 'Benadryl Cough Syrup', te: 'బెనాడ్రిల్', ta: 'பெனட்ரில்', mr: 'बेनाड्रिल', bn: 'বেনাড্রিল' },
    ['benadryl', 'cough syrup', 'बेनाड्रिल', 'बेनाड्रील', 'బెనాడ్రిల్', 'பெனட்ரில்', 'বেনাড্রিল']),
  P('m_vicks', 'Vicks VapoRub', 'piece', 95, { hi: 'Vicks', en: 'Vicks VapoRub', te: 'విక్స్', ta: 'விக்ஸ்', mr: 'विक्स', bn: 'ভিক্স' },
    ['vicks', 'viks', 'vaporub', 'विक्स', 'విక్స్', 'விக்ஸ்', 'ভিক্স']),
  P('m_ors', 'Electral ORS', 'packet', 22, { hi: 'ORS', en: 'Electral ORS', te: 'ఓఆర్ఎస్', ta: 'ஓஆர்எஸ்', mr: 'ओआरएस', bn: 'ওআরএস' },
    ['ors', 'electral', 'ओआरएस', 'इलेक्ट्रॉल', 'ఓఆర్ఎస్', 'ఎలక్ట్రాల్', 'ஓஆர்எஸ்', 'ওআরএস']),
  P('m_bandaid', 'Band-Aid', 'packet', 40, { hi: 'Band-Aid', en: 'Band-Aid', te: 'బ్యాండ్ ఎయిడ్', ta: 'பேண்ட் எய்ட்', mr: 'बँड एड', bn: 'ব্যান্ড এইড' },
    ['band aid', 'bandaid', 'hansaplast', 'बैंड एड', 'बैंडेड', 'బ్యాండ్ ఎయిడ్', 'பேண்ட் எய்ட்', 'बँड एड', 'ব্যান্ড এইড']),
  P('m_dettol', 'Dettol', 'piece', 85, { hi: 'Dettol', en: 'Dettol', te: 'డెట్టాల్', ta: 'டெட்டால்', mr: 'डेटॉल', bn: 'ডেটল' },
    ['dettol', 'detol', 'डेटॉल', 'डिटॉल', 'డెట్టాల్', 'டெட்டால்', 'ডেটল']),
  P('m_moov', 'Moov', 'piece', 120, { hi: 'Moov', en: 'Moov', te: 'మూవ్', ta: 'மூவ்', mr: 'मूव्ह', bn: 'মুভ' },
    ['moov', 'move cream', 'मूव', 'మూవ్', 'மூவ்', 'मूव्ह', 'মুভ']),
  P('m_thermometer', 'Thermometer', 'piece', 250, { hi: 'Thermometer', en: 'Thermometer', te: 'థర్మామీటర్', ta: 'தெர்மாமீட்டர்', mr: 'थर्मामीटर', bn: 'থার্মোমিটার' },
    ['thermometer', 'थर्मामीटर', 'థర్మామీటర్', 'தெர்மாமீட்டர்', 'থার্মোমিটার']),
  P('m_becosules', 'Becosules', 'strip', 50, { hi: 'Becosules', en: 'Becosules', te: 'బీకోస్యూల్స్', ta: 'பிகோசூல்ஸ்', mr: 'बिकोस्यूल्स', bn: 'বিকোসুলস' },
    ['becosules', 'becosule', 'बीकोस्यूल', 'बिकोसूल', 'బీకోస్యూల్స్', 'பிகோசூல்ஸ்', 'বিকোসুলস']),
];

// ------------------------------------------------------------------ other (stationery & gifts)

const OTHER_PRODUCTS: ProductSeed[] = [
  P('o_notebook', 'Notebook', 'piece', 40, { hi: 'Copy', en: 'Notebook', te: 'నోట్బుక్', ta: 'நோட்டு', mr: 'वही', bn: 'খাতা' },
    ['notebook', 'notebooks', 'note book', 'copy', 'kaapi', 'कॉपी', 'नोटबुक', 'నోట్బుక్', 'నోట్ బుక్', 'நோட்டு', 'वही', 'খাতা']),
  P('o_pen', 'Pen', 'piece', 10, { hi: 'Pen', en: 'Pen', te: 'పెన్', ta: 'பேனா', mr: 'पेन', bn: 'কলম' },
    ['pen', 'pens', 'kalam', 'पेन', 'कलम', 'పెన్', 'పెన్ను', 'பேனா', 'কলম']),
  P('o_pencil', 'Pencil', 'piece', 5, { hi: 'Pencil', en: 'Pencil', te: 'పెన్సిల్', ta: 'பென்சில்', mr: 'पेन्सिल', bn: 'পেন্সিল' },
    ['pencil', 'pencils', 'पेंसिल', 'पेन्सिल', 'పెన్సిల్', 'பென்சில்', 'পেন্সিল']),
  P('o_eraser', 'Eraser', 'piece', 5, { hi: 'Rubber', en: 'Eraser', te: 'రబ్బరు', ta: 'ரப்பர்', mr: 'खोडरबर', bn: 'রাবার' },
    ['eraser', 'rubber', 'रबर', 'इरेज़र', 'రబ్బరు', 'ఎరేజర్', 'ரப்பர்', 'खोडरबर', 'রাবার']),
  P('o_sharpener', 'Sharpener', 'piece', 5, { hi: 'Sharpener', en: 'Sharpener', te: 'షార్పనర్', ta: 'ஷார்ப்னர்', mr: 'शार्पनर', bn: 'কাটার' },
    ['sharpener', 'shapner', 'शार्पनर', 'షార్పనర్', 'ஷார்ப்னர்', 'কাটার']),
  P('o_geometry', 'Geometry box', 'piece', 120, { hi: 'Geometry box', en: 'Geometry box', te: 'జామెట్రీ బాక్స్', ta: 'ஜியோமெட்ரி பாக்ஸ்', mr: 'कंपास पेटी', bn: 'জ্যামিতি বক্স' },
    ['geometry box', 'geometry', 'compass box', 'ज्योमेट्री बॉक्स', 'कंपास', 'జామెట్రీ బాక్స్', 'ஜியோமெட்ரி பாக்ஸ்', 'कंपास पेटी', 'জ্যামিতি বক্স']),
  P('o_a4', 'A4 Paper', 'packet', 280, { hi: 'A4 kagaz', en: 'A4 Paper', te: 'A4 పేపర్', ta: 'A4 காகிதம்', mr: 'A4 कागद', bn: 'A4 কাগজ' },
    ['a4', 'a4 paper', 'a4 sheet', 'a4 kagaz', 'a4 कागज़', 'a4 पेपर', 'a4 పేపర్', 'a4 காகிதம்', 'a4 कागद', 'a4 কাগজ']),
  P('o_glue', 'Glue stick', 'piece', 25, { hi: 'Gond', en: 'Glue stick', te: 'గ్లూ స్టిక్', ta: 'பசை', mr: 'डिंक', bn: 'আঠা' },
    ['glue', 'glue stick', 'fevistick', 'gond', 'गोंद', 'ग्लू', 'గ్లూ', 'జిగురు', 'பசை', 'डिंक', 'আঠা']),
  P('o_tape', 'Cello tape', 'piece', 20, { hi: 'Tape', en: 'Cello tape', te: 'టేప్', ta: 'டேப்', mr: 'टेप', bn: 'টেপ' },
    ['tape', 'cello tape', 'cellotape', 'टेप', 'సెల్లో టేప్', 'టేప్', 'டேப்', 'টেপ']),
  P('o_chart', 'Chart paper', 'piece', 10, { hi: 'Chart', en: 'Chart paper', te: 'చార్ట్', ta: 'சார்ட்', mr: 'चार्ट', bn: 'চার্ট' },
    ['chart', 'chart paper', 'चार्ट', 'चार्ट पेपर', 'చార్ట్', 'சார்ட்', 'চার্ট']),
  P('o_crayons', 'Crayons', 'packet', 50, { hi: 'Crayons', en: 'Crayons', te: 'క్రేయాన్స్', ta: 'கிரேயான்ஸ்', mr: 'क्रेयॉन्स', bn: 'ক্রেয়ন' },
    ['crayons', 'crayon', 'क्रेयॉन', 'क्रेयॉन्स', 'క్రేయాన్స్', 'கிரேயான்ஸ்', 'ক্রেয়ন']),
  P('o_file', 'File folder', 'piece', 30, { hi: 'File', en: 'File folder', te: 'ఫైల్', ta: 'ஃபைல்', mr: 'फाईल', bn: 'ফাইল' },
    ['file', 'files', 'folder', 'फ़ाइल', 'फाइल', 'ఫైల్', 'ஃபைல்', 'பைல்', 'फाईल', 'ফাইল']),
  P('o_register', 'Register', 'piece', 80, { hi: 'Register', en: 'Register', te: 'రిజిస్టర్', ta: 'ரெஜிஸ்டர்', mr: 'रजिस्टर', bn: 'রেজিস্টার' },
    ['register', 'long book', 'रजिस्टर', 'రిజిస్టర్', 'ரெஜிஸ்டர்', 'রেজিস্টার']),
  P('o_giftwrap', 'Gift wrap', 'piece', 15, { hi: 'Gift paper', en: 'Gift wrap', te: 'గిఫ్ట్ పేపర్', ta: 'கிஃப்ட் பேப்பர்', mr: 'गिफ्ट पेपर', bn: 'গিফট পেপার' },
    ['gift wrap', 'gift paper', 'wrapping paper', 'गिफ्ट पेपर', 'గిఫ్ట్ పేపర్', 'கிஃப்ட் பேப்பர்', 'গিফট পেপার']),
];

// ------------------------------------------------------------------ profiles

/** Languages without their own examples for a business show the English ones. */
const withFallback = (own: Partial<Record<Lang, string[]>> & { en: string[] }): Record<Lang, string[]> => ({
  hi: own.hi ?? own.en, en: own.en, te: own.te ?? own.en, ta: own.ta ?? own.en, mr: own.mr ?? own.en, bn: own.bn ?? own.en,
});

const SHOP_DETAILS = { address: '12, Main Bazaar Road, Ameerpet, Hyderabad', contactPhone: '9876543210' };

export const BUSINESS_PROFILES: Record<Business, BusinessProfile> = {
  grocery: {
    id: 'grocery',
    label: 'Kirana / Grocery',
    category: 'grocery',
    demoShop: { shopName: 'Sharma Kirana Store', ownerName: 'Rajesh Sharma', ...SHOP_DETAILS, contactEmail: 'sharma.kirana@example.com' },
    products: [...PRODUCT_SEEDS, ...DEMO_EXTRA_SEEDS],
    history: [
      [6, [['p_atta', 5], ['p_namak', 1]]],
      [5, [['p_doodh', 2], ['p_biscuit', 4]]],
      [5, [['p_chawal', 3], ['p_daal', 1], ['p_tel', 1]]],
      [4, [['p_aloo', 2], ['p_pyaaz', 2]]],
      [3, [['p_sabun', 3], ['p_chaipatti', 1]]],
      [3, [['p_cheeni', 2], ['p_doodh', 1]]],
      [2, [['p_atta', 10], ['p_daal', 2], ['p_namak', 1]]],
      [1, [['p_doodh', 2], ['p_biscuit', 2], ['p_aloo', 1]]],
    ],
    openings: { ramesh: 250, sunita: 120, imran: 0 },
    examples: GROCERY_EXAMPLES,
    demoSteps: GROCERY_STEPS,
    tryScripts: {
      hi: ['Daal 2 kilo 180, chawal 5 kilo 300', 'Cheeni 1 kilo 45', 'Cheeni hata do', '100 cash mila, baaki Ramesh ke khate mein', 'Haan', 'Ramesh ka kitna baaki hai?'],
      en: ['Rice 5 kg 300, oil 1 litre 140', 'Sugar 1 kg 45', 'Remove sugar', '100 paid in cash, rest on Ramesh account', 'Yes', 'How much does Ramesh owe?'],
      te: ['పప్పు 2 కిలో 180', 'బియ్యం 5 కిలో 300', '100 నగదు ఇచ్చారు, మిగతా రమేష్ ఖాతాలో', 'అవును', 'రమేష్ ఎంత బాకీ?'],
    },
    knows: 'Loose goods by kilo and litre, packets, “50 ka cheeni”, and everyday names for groceries in six languages.',
  },
  clothing: {
    id: 'clothing',
    label: 'Clothing',
    category: 'clothing',
    demoShop: { shopName: 'Lakshmi Textiles', ownerName: 'Suresh Gupta', ...SHOP_DETAILS, contactEmail: 'lakshmi.textiles@example.com' },
    products: CLOTHING_PRODUCTS,
    history: [
      [6, [['c_shirt', 2], ['c_banian', 3]]],
      [5, [['c_saree', 1], ['c_dupatta', 1]]],
      [5, [['c_jeans', 1], ['c_tshirt', 2]]],
      [4, [['c_cotton', 4], ['c_kurti', 1]]],
      [3, [['c_kurta', 1], ['c_socks', 2]]],
      [2, [['c_leggings', 2], ['c_towel', 1]]],
      [1, [['c_lungi', 1], ['c_shirt', 1]]],
    ],
    openings: { ramesh: 1500, sunita: 800, imran: 0 },
    examples: withFallback({
      hi: ['Do shirt XL', 'Jeans 32 size ek', 'Neeli saree 1200', 'Cotton kapda dhai meter', 'Teen pair socks', 'Sunita ke khate mein daal do'],
      en: ['Two shirts XL', 'One jeans size 32', 'Blue saree 1200', 'Cotton cloth 2.5 metre', 'Three pair socks', 'Put it on Sunita account'],
      te: ['రెండు చొక్కా XL', 'జీన్స్ 32 సైజ్ ఒకటి', 'నీలం చీర 1200', 'కాటన్ బట్ట 2 మీటర్', 'సునీత ఖాతాలో రాయండి'],
    }),
    demoSteps: [
      { label: 'Two shirts in XL, one jeans size 32', text: 'Do shirt XL, ek jeans 32 size' },
      { label: 'Same shirt in M: a new line', text: 'Ek shirt M size bhi' },
      { label: 'A blue saree for ₹1,100', text: 'Ek neeli saree 1100' },
      { label: 'Cloth by the metre', text: 'Cotton kapda dhai meter' },
      { label: 'Remove the jeans', text: 'Jeans hata do' },
      { label: '₹100 discount', text: 'Sau rupaye kam karo' },
      { label: "Put on Sunita's udhaar", text: 'Sunita ke khate mein daal do' },
      { label: 'Confirm', text: 'Haan' },
      { label: "Sunita's balance", text: 'Sunita ka kitna baaki hai?' },
      { label: 'Next bill: socks by the pair', text: 'Teen pair socks, do baniyan' },
      { label: 'Paid by UPI', text: 'PhonePe se mila' },
      { label: "Today's summary", text: 'Aaj kitna bika?' },
    ],
    tryScripts: {
      hi: ['Do shirt XL, ek jeans 32 size', 'Ek shirt M size bhi', 'Neeli saree 1100', 'Jeans hata do', 'Sunita ke khate mein daal do', 'Haan'],
      en: ['Two shirts XL and one jeans size 32', 'One shirt size M', 'Blue saree 1100', 'Remove jeans', 'Put it on Sunita account', 'Yes'],
      te: ['రెండు చొక్కా XL', 'ఒక జీన్స్ 32 సైజ్', 'నీలం చీర 1100', 'సునీత ఖాతాలో రాయండి', 'అవును'],
    },
    knows: 'Sizes (XL, 32 size, 8 number) and colours on each line, cloth by the metre, socks by the pair, everyday names for garments.',
  },
  medical: {
    id: 'medical',
    label: 'Medical',
    category: 'medical',
    demoShop: { shopName: 'Sri Sai Medicals', ownerName: 'Venkat Rao', ...SHOP_DETAILS, contactEmail: 'srisai.medicals@example.com' },
    products: MEDICAL_PRODUCTS,
    history: [
      [6, [['m_dolo', 2], ['m_vicks', 1]]],
      [5, [['m_benadryl', 1], ['m_cetirizine', 1]]],
      [5, [['m_ors', 4], ['m_eno', 2]]],
      [4, [['m_pan40', 1], ['m_becosules', 1]]],
      [3, [['m_dettol', 1], ['m_bandaid', 1]]],
      [2, [['m_crocin', 2], ['m_moov', 1]]],
      [1, [['m_combiflam', 1], ['m_thermometer', 1]]],
    ],
    openings: { ramesh: 300, sunita: 0, imran: 450 },
    examples: withFallback({
      hi: ['Dolo 650 do patta', 'Bukhar ki goli', 'Khansi ki dawai', 'Pan 40 ek patta', 'Imran ke khate mein likh do', 'Imran ne 100 diye'],
      en: ['Dolo 650 two strips', 'Something for fever', 'Cough syrup', 'Pan 40 one strip', 'Put it on Imran account', 'Imran paid 100'],
      te: ['డోలో 650 రెండు స్ట్రిప్', 'జ్వరం మాత్ర', 'దగ్గు మందు', 'ఇమ్రాన్ ఖాతాలో రాయండి', 'ఇమ్రాన్ 100 ఇచ్చాడు'],
    }),
    demoSteps: [
      { label: 'Ask by complaint: fever', text: 'Bukhar ki goli do patta' },
      { label: 'Pick one', text: 'Dolo' },
      { label: 'Cough medicine and Vicks', text: 'Khansi ki dawai aur ek Vicks' },
      { label: 'A name with a number in it', text: 'Pan 40 ek patta' },
      { label: 'Remove Vicks', text: 'Vicks hata do' },
      { label: '₹10 discount', text: 'Das rupaye kam karo' },
      { label: "Put on Imran's udhaar", text: 'Imran ke khate mein likh do' },
      { label: 'Confirm', text: 'Haan' },
      { label: "Imran's balance", text: 'Imran ka kitna baaki hai?' },
      { label: '₹200 repayment', text: 'Imran ne 200 diye' },
      { label: 'Confirm', text: 'Haan' },
      { label: "Today's summary", text: 'Aaj kitna bika?' },
    ],
    tryScripts: {
      hi: ['Bukhar ki goli do patta', 'Dolo', 'Khansi ki dawai aur ek Vicks', 'Pan 40 ek patta', 'Imran ke khate mein likh do', 'Haan'],
      en: ['Fever tablets two strips', 'Dolo', 'Cough syrup and one Vicks', 'Pan 40 one strip', 'Put it on Imran account', 'Yes'],
      te: ['జ్వరం మాత్ర రెండు స్ట్రిప్', 'డోలో', 'దగ్గు మందు, ఒక విక్స్', 'ఇమ్రాన్ ఖాతాలో రాయండి', 'అవును'],
    },
    knows: 'Medicines by strip (patta), names with numbers (Dolo 650, Pan 40), and complaints like “bukhar ki goli” — it asks which medicine when several fit, never guesses.',
  },
  other: {
    id: 'other',
    label: 'Other',
    category: 'other',
    demoShop: { shopName: 'Vijay Stationery & Gifts', ownerName: 'Vijay Kumar', ...SHOP_DETAILS, contactEmail: 'vijay.stationery@example.com' },
    products: OTHER_PRODUCTS,
    history: [
      [6, [['o_notebook', 4], ['o_pen', 5]]],
      [5, [['o_geometry', 1], ['o_pencil', 6]]],
      [5, [['o_a4', 1], ['o_file', 2]]],
      [4, [['o_chart', 5], ['o_glue', 1]]],
      [3, [['o_crayons', 1], ['o_eraser', 2]]],
      [2, [['o_register', 1], ['o_tape', 2]]],
      [1, [['o_giftwrap', 3], ['o_sharpener', 2]]],
    ],
    openings: { ramesh: 200, sunita: 0, imran: 150 },
    examples: withFallback({
      hi: ['Paanch neele pen, do kaale pen', 'Teen copy aur ek geometry box', 'A4 paper ek packet', 'Pencil das', 'Ramesh ke khate mein daal do', 'Aaj kitna bika?'],
      en: ['Five blue pens, two black pens', 'Three notebooks and one geometry box', 'A4 paper one packet', 'Ten pencils', 'Put it on Ramesh account', "Today's sales"],
      te: ['ఐదు నీలం పెన్, రెండు నల్ల పెన్', 'మూడు నోట్బుక్', 'A4 పేపర్ ఒక ప్యాకెట్', 'రమేష్ ఖాతాలో రాయండి'],
    }),
    demoSteps: [
      { label: 'Same pen, two colours', text: 'Paanch neele pen, do kaale pen' },
      { label: 'Notebooks and a geometry box', text: 'Teen copy aur ek geometry box' },
      { label: 'A name with a number in it', text: 'A4 paper ek packet' },
      { label: 'Ten pencils', text: 'Pencil das' },
      { label: 'Remove the geometry box', text: 'Geometry box hata do' },
      { label: "Put on Ramesh's udhaar", text: 'Ramesh ke khate mein daal do' },
      { label: 'Confirm', text: 'Haan' },
      { label: "Ramesh's balance", text: 'Ramesh ka kitna baaki hai?' },
      { label: 'Next bill: part cash, rest udhaar', text: 'Chart paper das, ek glue stick' },
      { label: 'Split the payment', text: '50 cash mila, baaki Imran ke khate mein' },
      { label: 'Confirm', text: 'Haan' },
      { label: "Today's summary", text: 'Aaj kitna bika?' },
    ],
    tryScripts: {
      hi: ['Paanch neele pen, do kaale pen', 'Teen copy aur ek geometry box', 'A4 paper ek packet', 'Geometry box hata do', 'Ramesh ke khate mein daal do', 'Haan'],
      en: ['Five blue pens and two black pens', 'Three notebooks and one geometry box', 'A4 paper one packet', 'Remove geometry box', 'Put it on Ramesh account', 'Yes'],
      te: ['ఐదు నీలం పెన్', 'మూడు నోట్బుక్', 'A4 పేపర్ ఒక ప్యాకెట్', 'రమేష్ ఖాతాలో రాయండి', 'అవును'],
    },
    knows: 'Any shop’s own price list: colours and sizes on each line, names with numbers (A4 paper), and everyday names for stationery, gifts, electricals and household items.',
  },
};

export const profileOf = (b: Business): BusinessProfile => BUSINESS_PROFILES[b];
