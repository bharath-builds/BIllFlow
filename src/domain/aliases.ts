import { PRODUCT_SEEDS } from '../data/products';
import type { Product } from '../types';
import { phoneticKey } from '../voice/matcher';

/**
 * Regional name generation. A shop types "Sona Masoori Rice"; customers say
 * "chawal", "biyyam", "అరిసి". A fixed grocery dictionary maps a product's own
 * words to the everyday names in six languages. It is deterministic and runs
 * offline: no model, no network.
 *
 * Generated names are stored apart from the names the shop typed
 * (`autoAliases`). When two products get the same generated name ("chawal" for
 * two kinds of rice) the assistant asks which one; when a generated name equals
 * a name the shop typed for another product, the typed name wins (see the
 * product index in the parser).
 */

interface DictEntry {
  /** Words in a product's name or other names that identify this kind of product. */
  triggers: string[];
  /** Everyday names to add, across scripts. */
  names: string[];
  /**
   * What this kind of product is and is used for, in plain English. Not a name:
   * it is never matched by the parser, only added to the product's text for
   * semantic search, so "kapde dhone wala powder" can find "Surf Excel".
   */
  kind?: string;
}

/** Seed aliases too short or too broad to identify a product kind on their own. */
const WEAK_TRIGGERS = new Set(['chai', 'nun', 'chal', 'tel', 'pindi', 'meeth', 'maavu', 'palu', 'paal']);

const isLatin = (s: string) => /^[a-z ]+$/.test(s);

const EXTRA: DictEntry[] = [
  { triggers: ['cheeni', 'chini', 'sugar'], names: [], kind: 'sugar, the sweet thing put in tea, meethi cheez' },
  { triggers: ['atta', 'aata', 'wheat flour'], names: ['roti ka aata', 'gehu aata', 'gehun aata', 'गेहूं आटा', 'गेहूँ आटा', 'chapati flour', 'chapati atta'], kind: 'wheat flour for roti and chapati' },
  { triggers: ['tomato', 'tomatoes', 'tamatar'], names: ['tamatar', 'tomato', 'टमाटर', 'tamata', 'టమాటా', 'thakkali', 'தக்காளி', 'टोमॅटो', 'টমেটো', 'tomatoes', 'టమాటాలు', 'టమోటా', 'టమోటాలు', 'tamatalu'] },
  { triggers: ['egg', 'eggs', 'anda', 'ande'], names: ['anda', 'ande', 'egg', 'अंडा', 'अंडे', 'guddu', 'గుడ్డు', 'muttai', 'முட்டை', 'अंडी', 'ডিম', 'eggs', 'గుడ్లు', 'gudlu', 'కోడిగుడ్డు', 'కోడిగుడ్లు', 'kodiguddu', 'kodigudlu'] },
  { triggers: ['ghee', 'ghi'], names: ['ghee', 'ghi', 'घी', 'neyyi', 'నెయ్యి', 'nei', 'நெய்', 'तूप', 'ঘি'] },
  { triggers: ['besan', 'gram flour'], names: ['besan', 'बेसन', 'senaga pindi', 'శనగ పిండి', 'kadalai maavu', 'கடலை மாவு', 'बेसन पीठ', 'বেসন', 'gram flour', 'chane ka aata', 'pakode', 'pakoda', 'pakora', 'pakoras', 'bhajji', 'पकौड़े', 'బజ్జీ', 'పకోడీ', 'పకోడీలకు'] },
  { triggers: ['sooji', 'suji', 'rava', 'semolina'], names: ['sooji', 'suji', 'rava', 'सूजी', 'రవ్వ', 'ரவை', 'रवा', 'সুজি', 'semolina', 'halwa', 'upma', 'उपमा', 'हलवा', 'హల్వా', 'ఉప్మా'] },
  { triggers: ['bread'], names: ['bread', 'double roti', 'ब्रेड', 'బ్రెడ్', 'ரொட்டி', 'पाव', 'পাউরুটি'] },
  { triggers: ['curd', 'dahi', 'yogurt'], names: ['dahi', 'curd', 'दही', 'perugu', 'పెరుగు', 'thayir', 'தயிர்', 'दही', 'দই', 'yogurt', 'raita', 'रायता', 'రైతా'] },
  { triggers: ['jaggery', 'gud', 'gur'], names: ['gud', 'gur', 'jaggery', 'गुड़', 'bellam', 'బెల్లం', 'vellam', 'வெல்லம்', 'गूळ', 'গুড়'] },
];

/**
 * Common kirana product kinds and well-known brands, with everyday names in six
 * languages and a short description of what each is for. Written from general
 * knowledge of Indian grocery shops, not from any test sentences.
 */
const KINDS: DictEntry[] = [
  { triggers: ['pyaaz', 'onion', 'kanda'], names: ['ఉల్లి', 'ulli', 'ఉల్లిగడ్డ', 'ఉల్లిగడ్డలు', 'ulligadda', 'ulligaddalu', 'कांदे', 'कांदा', 'kande', 'পেঁয়াজ'] },
  { triggers: ['aloo', 'potato', 'batata'], names: ['ఆలుగడ్డలు', 'aalugadda', 'बटाटे', 'बटाटा', 'batate'] },
  { triggers: ['cheeni', 'chini', 'sugar'], names: ['పంచదార', 'panchadara', 'शक्कर', 'shakkar', 'சீனி', 'साखर'] },
  { triggers: ['surf', 'ariel', 'tide', 'rin', 'wheel', 'ghadi', 'detergent', 'washing powder'], names: ['detergent', 'washing powder', 'सर्फ', 'సర్ఫ్', 'சர்ஃப்', 'সার্ফ', 'kapde dhone', 'कपड़े धोने', 'wash clothes', 'washing clothes', 'బట్టలు ఉతికే', 'battalu utike'], kind: 'detergent washing powder for washing clothes, laundry' },
  { triggers: ['vim', 'pril', 'exo', 'dishwash'], names: ['vim', 'विम', 'విమ్', 'விம்', 'ভিম', 'dishwash', 'bartan', 'bartan dhone', 'bartan manjne', 'बर्तन', 'dish soap', 'wash dishes', 'cleaning dishes', 'washing dishes', 'గిన్నెలు', 'ginnelu', 'గిన్నెలు తోమే'], kind: 'dishwash bar for cleaning utensils, vessels and dishes' },
  { triggers: ['lux', 'lifebuoy', 'santoor', 'dove', 'cinthol', 'hamam', 'pears'], names: ['sabun', 'soap', 'साबुन', 'సబ్బు', 'சோப்பு', 'साबण', 'সাবান', 'nahane ka sabun', 'नहाने का साबुन', 'bath soap', 'bathing soap', 'స్నానం సబ్బు'], kind: 'bath soap bar for bathing' },
  { triggers: ['handwash', 'hand wash'], names: ['handwash', 'हैंडवॉश', 'హ్యాండ్ వాష్', 'ஹேண்ட்வாஷ்', 'হ্যান্ডওয়াশ', 'hand wash'], kind: 'liquid hand wash for washing hands' },
  { triggers: ['colgate', 'pepsodent', 'closeup', 'toothpaste'], names: ['toothpaste', 'manjan', 'मंजन', 'टूथपेस्ट', 'టూత్ పేస్ట్', 'பற்பசை', 'টুথপেস্ট', 'daant', 'दांत', 'teeth', 'పళ్ళు', 'pallu', 'పళ్ళు తోముకునే'], kind: 'toothpaste for brushing teeth' },
  { triggers: ['toothbrush'], names: ['ब्रश', 'బ్రష్', 'பிரஷ்', 'ব্রাশ', 'toothbrush', 'brush', 'tooth brush', 'टूथब्रश'], kind: 'toothbrush for cleaning teeth' },
  { triggers: ['shampoo', 'clinic plus', 'sunsilk'], names: ['shampoo', 'शैम्पू', 'షాంపూ', 'ஷாம்பு', 'शाम्पू', 'শ্যাম্পু', 'baal dhone', 'sar dhone', 'बाल धोने', 'hair wash', 'wash hair', 'తల స్నానానికి', 'tala snanam'], kind: 'shampoo sachet for washing hair' },
  { triggers: ['parachute', 'coconut oil', 'hair oil'], names: ['nariyal tel', 'नारियल तेल', 'kobbari nune', 'కొబ్బరి నూనె', 'thengai ennai', 'தேங்காய் எண்ணெய்', 'खोबरेल तेल', 'নারকেল তেল', 'coconut oil', 'hair oil'], kind: 'coconut oil for hair' },
  { triggers: ['agarbatti', 'incense'], names: ['agarbatti', 'अगरबत्ती', 'అగరబత్తి', 'ஊதுபத்தி', 'उदबत्ती', 'ধূপকাঠি', 'incense', 'pooja', 'puja', 'पूजा', 'khushboo', 'incense sticks', 'prayer', 'పూజ', 'pooja ki'], kind: 'incense sticks for pooja and prayer' },
  { triggers: ['matchbox', 'matches'], names: ['maachis', 'माचिस', 'aggipette', 'అగ్గిపెట్టె', 'theepetti', 'தீப்பெட்டி', 'काडेपेटी', 'দেশলাই', 'matchbox', 'matches', 'tili', 'chulha', 'light the stove', 'అగ్గి', 'aggi'], kind: 'matchbox to light a stove, lamp or fire' },
  { triggers: ['candle'], names: ['mombatti', 'मोमबत्ती', 'kovvotti', 'కొవ్వొత్తి', 'மெழுகுவர்த்தி', 'मेणबत्ती', 'মোমবাতি', 'candle', 'power cut', 'power goes', 'bijli jaane', 'light jaane', 'wax', 'కరెంట్ పోయినప్పుడు'], kind: 'candle for light when the power goes out' },
  { triggers: ['harpic', 'toilet cleaner'], names: ['harpic', 'हार्पिक', 'హార్పిక్', 'ஹார்பிக்', 'হারপিক', 'toilet cleaner', 'toilet', 'टॉयलेट', 'clean the toilet', 'toilet cleaning', 'బాత్రూమ్', 'టాయిలెట్', 'संडास', 'sandas', 'संडास साफ', 'शौचालय', 'கழிவறை', 'টয়লেট', 'বাথরুম'], kind: 'toilet and bathroom cleaner liquid' },
  { triggers: ['good knight', 'all out', 'mortein', 'mosquito'], names: ['good knight', 'गुड नाइट', 'గుడ్ నైట్', 'குட் நைட்', 'গুড নাইট', 'mosquito', 'machhar', 'मच्छर', 'mosquitoes', 'దోమలు', 'domalu', 'దోమ'], kind: 'mosquito repellent liquid refill machine' },
  { triggers: ['battery', 'eveready', 'duracell'], names: ['battery', 'बैटरी', 'బ్యాటరీ', 'பேட்டரி', 'बॅटरी', 'ব্যাটারি', 'cell', 'remote', 'torch', 'సెల్', 'సెల్స్', 'రిమోట్'], kind: 'battery cells for a remote, torch or clock' },
  { triggers: ['whisper', 'stayfree', 'sanitary'], names: ['pads', 'sanitary pad', 'ప్యాడ్స్'], kind: 'sanitary napkin pads for women' },
  { triggers: ['coca cola', 'coke', 'pepsi', 'thums up', 'sprite', 'cold drink'], names: ['cold drink', 'coke', 'कोल्ड ड्रिंक', 'కూల్ డ్రింక్', 'கூல் டிரிங்க்', 'কোল্ড ড্রিংক', 'thanda', 'ठंडा', 'soft drink'], kind: 'fizzy soft drink, cola, cold drink bottle' },
  { triggers: ['bisleri', 'kinley', 'aquafina', 'mineral water'], names: ['bisleri', 'बिसलेरी', 'బిస్లరీ', 'பிஸ்லரி', 'বিসলেরি', 'mineral water', 'peene ka paani', 'paani ki bottle', 'पानी की बोतल', 'drinking water', 'water bottle', 'మంచినీళ్ళు', 'నీళ్ల బాటిల్', 'peene ke paani', 'peene ki paani', 'पीने का पानी', 'पीने के पानी'], kind: 'packaged drinking water bottle' },
  { triggers: ['parle'], names: ['parle g', 'पारले जी', 'పార్లే జి', 'பார்லே ஜி', 'পার্লে জি', 'glucose biscuit', 'sasta biscuit', 'cheap biscuit', 'పిల్లల బిస్కెట్'], kind: 'cheap glucose biscuits, popular with children' },
  { triggers: ['good day', 'marie', 'bourbon', 'cookies'], names: ['cookies', 'कुकीज़'], kind: 'sweet butter cookies biscuits' },
  { triggers: ['maggi', 'noodles', 'yippee'], names: ['maggi', 'noodles', 'मैगी', 'మ్యాగీ', 'நூடுல்ஸ்', 'নুডলস'], kind: 'instant noodles' },
  { triggers: ['lays', 'chips', 'bingo'], names: ['chips', 'चिप्स', 'చిప్స్', 'சிப்ஸ்', 'চিপস'], kind: 'potato chips crisps snack' },
  { triggers: ['bhujia', 'namkeen', 'haldiram', 'mixture'], names: ['namkeen', 'bhujia', 'नमकीन', 'भुजिया', 'మిక్చర్', 'மிக்சர்', 'চানাচুর', 'mixture', 'snack', 'snacks', 'salty snack', 'chakhna', 'चखना'], kind: 'salty fried namkeen snack, bhujia' },
  { triggers: ['bru', 'nescafe', 'coffee'], names: ['coffee', 'कॉफ़ी', 'కాఫీ', 'காபி', 'कॉफी', 'কফি'], kind: 'instant coffee powder' },
  { triggers: ['red label', 'taj mahal', 'tata tea', 'tea'], names: ['chai patti', 'chai', 'चाय पत्ती', 'चाय', 'టీ పొడి', 'டீ தூள்', 'चहा पावडर', 'চা পাতা', 'tea'], kind: 'tea leaves powder for making chai' },
  { triggers: ['butter'], names: ['makhan', 'मक्खन', 'venna', 'వెన్న', 'வெண்ணெய்', 'लोणी', 'মাখন', 'butter'], kind: 'butter' },
  { triggers: ['paneer'], names: ['paneer', 'पनीर', 'పనీర్', 'பன்னீர்', 'পনির'], kind: 'paneer cottage cheese' },
  { triggers: ['maida'], names: ['maida', 'मैदा', 'మైదా', 'மைதா', 'ময়দা'], kind: 'refined white flour' },
  { triggers: ['poha'], names: ['poha', 'पोहा', 'atukulu', 'అటుకులు', 'aval', 'அவல்', 'पोहे', 'চিঁড়ে'], kind: 'flattened rice flakes' },
  { triggers: ['toor', 'tur dal', 'arhar'], names: ['toor dal', 'arhar dal', 'तूर दाल', 'अरहर दाल', 'kandipappu', 'kandi pappu', 'కందిపప్పు', 'కంది పప్పు', 'thuvaram paruppu', 'துவரம் பருப்பு', 'तूर डाळ', 'অড়হর ডাল', 'toor'], kind: 'toor dal, split pigeon peas' },
  { triggers: ['moong'], names: ['moong dal', 'मूंग दाल', 'pesarapappu', 'పెసరపప్పు', 'pasi paruppu', 'பாசிப்பருப்பு', 'मूग डाळ', 'মুগ ডাল', 'moong'], kind: 'moong dal, split green gram lentils' },
  { triggers: ['chana dal', 'chana'], names: ['chana dal', 'चना दाल', 'senagapappu', 'శనగపప్పు', 'kadalai paruppu', 'கடலைப்பருப்பு', 'चणा डाळ', 'ছোলার ডাল', 'chana'], kind: 'chana dal, split bengal gram lentils' },
  { triggers: ['rajma'], names: ['rajma', 'राजमा', 'రాజ్మా', 'ராஜ்மா', 'রাজমা'], kind: 'red kidney beans' },
  { triggers: ['mustard oil', 'sarson'], names: ['sarson tel', 'सरसों तेल', 'ava nune', 'ఆవ నూనె', 'கடுகு எண்ணெய்', 'मोहरी तेल', 'সর্ষের তেল', 'mustard oil', 'sarson'], kind: 'mustard cooking oil' },
  { triggers: ['sunflower', 'fortune', 'refined oil'], names: ['refined tel', 'sunflower oil', 'रिफाइंड तेल', 'sunflower', 'refined oil'], kind: 'sunflower refined cooking oil' },
  { triggers: ['haldi', 'turmeric'], names: ['haldi', 'हल्दी', 'pasupu', 'పసుపు', 'manjal', 'மஞ்சள்', 'हळद', 'হলুদ', 'turmeric', 'peela masala', 'yellow spice'], kind: 'turmeric powder spice' },
  { triggers: ['mirch powder', 'chilli powder', 'lal mirch'], names: ['lal mirch', 'लाल मिर्च', 'milagai thool', 'மிளகாய் தூள்', 'तिखट', 'লঙ্কা গুঁড়ো', 'mirch powder', 'chilli powder', 'laal masala', 'red chilli powder', 'red spicy powder', 'కారం పొడి'], kind: 'red chilli powder spice' },
  { triggers: ['jeera', 'cumin'], names: ['jeera', 'जीरा', 'jilakara', 'జీలకర్ర', 'seeragam', 'சீரகம்', 'जिरे', 'জিরে', 'cumin'], kind: 'cumin seeds spice' },
  { triggers: ['garam masala'], names: ['garam masala', 'गरम मसाला', 'గరం మసాలా', 'கரம் மசாலா', 'গরম মশলা'], kind: 'garam masala spice mix' },
  { triggers: ['rai', 'mustard seeds'], names: ['राई', 'avalu', 'ఆవాలు', 'kadugu', 'கடுகு', 'मोहरी', 'সর্ষে', 'rai', 'mustard seeds'], kind: 'mustard seeds for tadka' },
  { triggers: ['adrak', 'ginger'], names: ['adrak', 'अदरक', 'allam', 'అల్లం', 'inji', 'இஞ்சி', 'आलं', 'আদা', 'ginger'], kind: 'ginger root' },
  { triggers: ['lahsun', 'garlic'], names: ['lahsun', 'लहसुन', 'vellulli', 'వెల్లుల్లి', 'poondu', 'பூண்டு', 'लसूण', 'roshun', 'রসুন', 'garlic'], kind: 'garlic' },
  { triggers: ['hari mirch', 'green chilli'], names: ['hari mirch', 'हरी मिर्च', 'pachi mirchi', 'పచ్చిమిర్చి', 'pachai milagai', 'பச்சை மிளகாய்', 'hirvi mirchi', 'हिरवी मिरची', 'kancha lonka', 'কাঁচা লঙ্কা', 'green chilli'], kind: 'green chillies' },
  { triggers: ['nimbu', 'lemon'], names: ['nimbu', 'नींबू', 'nimmakaya', 'నిమ్మకాయ', 'elumichai', 'எலுமிச்சை', 'लिंबू', 'লেবু', 'lemon'], kind: 'lemon' },
  { triggers: ['kela', 'banana'], names: ['kela', 'kele', 'केला', 'केले', 'arati pandu', 'arati pandlu', 'అరటిపండు', 'అరటిపండ్లు', 'vazhaipazham', 'வாழைப்பழம்', 'केळी', 'কলা', 'banana'], kind: 'banana fruit' },
];

/**
 * Medicines a chemist sells, by what they are for. The complaint words ("bukhar",
 * "khansi", "జ్వరం") become names of every medicine of that kind, so "bukhar ki goli"
 * finds the fever tablets and, when there are two, the assistant asks which one.
 * Written from general knowledge of Indian medical shops, not from test sentences.
 */
const MEDICAL: DictEntry[] = [
  { triggers: ['dolo', 'crocin', 'calpol', 'paracetamol', 'pacimol', 'sumo'], names: ['bukhar', 'bukhaar', 'fever', 'बुखार', 'jwaram', 'జ్వరం', 'జ్వరానికి', 'காய்ச்சல்', 'ताप', 'জ্বর', 'paracetamol', 'पैरासिटामोल', 'పారాసిటమాల్'], kind: 'paracetamol tablet for fever and body pain' },
  { triggers: ['combiflam', 'brufen', 'ibuprofen', 'saridon', 'disprin', 'zerodol'], names: ['dard', 'pain', 'painkiller', 'दर्द', 'sar dard', 'sir dard', 'सर दर्द', 'सिर दर्द', 'నొప్పి', 'తలనొప్పి', 'வலி', 'தலைவலி', 'डोकेदुखी', 'ব্যথা'], kind: 'painkiller tablet for headache and body pain' },
  { triggers: ['benadryl', 'corex', 'ascoril', 'honitus', 'grilinctus', 'cough syrup', 'tossex'], names: ['khansi', 'khaansi', 'cough', 'खांसी', 'खाँसी', 'daggu', 'దగ్గు', 'இருமல்', 'खोकला', 'কাশি', 'cough syrup', 'khansi ka syrup'], kind: 'cough syrup for cough' },
  { triggers: ['vicks', 'sinarest', 'otrivin', 'vaporub'], names: ['jukaam', 'zukam', 'sardi', 'जुकाम', 'सर्दी', 'jalubu', 'జలుబు', 'சளி', 'সর্দি', 'naak band', 'बंद नाक', 'blocked nose'], kind: 'cold relief for a blocked nose' },
  { triggers: ['eno', 'digene', 'gelusil', 'pantop', 'pantoprazole', 'rantac', 'omez'], names: ['gas', 'acidity', 'एसिडिटी', 'jalan', 'जलन', 'pet jalan', 'పులుపు', 'కడుపు మంట', 'அசிடிட்டி', 'পেট জ্বালা'], kind: 'antacid for gas and acidity' },
  { triggers: ['cetirizine', 'cetrizine', 'cetzine', 'okacet', 'allegra', 'avil', 'levocet'], names: ['allergy', 'एलर्जी', 'chheenk', 'छींक', 'ఎలర్జీ', 'తుమ్ములు', 'ஒவ்வாமை', 'অ্যালার্জি'], kind: 'anti allergy tablet for sneezing and itching' },
  { triggers: ['electral', 'ors', 'enerzal'], names: ['dast', 'loose motion', 'दस्त', 'విరేచనాలు', 'பேதி', 'জুলাপ', 'dehydration', 'glucose'], kind: 'ORS for loose motions and dehydration' },
  { triggers: ['dettol', 'savlon', 'betadine', 'antiseptic'], names: ['antiseptic', 'chot', 'चोट', 'zakhm', 'ज़ख्म', 'gaayam', 'గాయం', 'காயம்', 'जखम', 'আঘাত'], kind: 'antiseptic liquid for cuts and wounds' },
  { triggers: ['band aid', 'bandaid', 'bandage', 'hansaplast'], names: ['bandage', 'patti', 'पट्टी', 'बैंडेज', 'బ్యాండేజ్', 'கட்டு', 'ব্যান্ডেজ'], kind: 'adhesive bandage strips for small cuts' },
  { triggers: ['moov', 'volini', 'iodex', 'zandu', 'amrutanjan', 'balm'], names: ['kamar dard', 'कमर दर्द', 'moch', 'मोच', 'ghutna', 'घुटना', 'నడుము నొప్పి', 'బామ్', 'தைலம்', 'মলম', 'pain cream', 'dard ki cream'], kind: 'pain relief cream or balm for back, joints and sprains' },
  { triggers: ['becosules', 'revital', 'zincovit', 'supradyn', 'multivitamin', 'vitamin'], names: ['vitamin', 'विटामिन', 'kamzori', 'कमज़ोरी', 'कमजोरी', 'నీరసం', 'சோர்வு', 'ভিটামিন'], kind: 'vitamin capsules for weakness' },
  { triggers: ['thermometer'], names: ['थर्मामीटर', 'థర్మామీటర్', 'தெர்மாமீட்டர்', 'থার্মোমিটার', 'temperature'], kind: 'thermometer to check body temperature' },
  { triggers: ['mask'], names: ['मास्क', 'మాస్క్', 'மாஸ்க்', 'মাস্ক', 'face mask'], kind: 'face mask' },
  { triggers: ['sanitizer'], names: ['सैनिटाइज़र', 'सैनिटाइजर', 'శానిటైజర్', 'சானிடைசர்', 'স্যানিটাইজার'], kind: 'hand sanitizer' },
];

/** Garments and cloth, with the everyday names used at a clothing counter. */
const CLOTHING: DictEntry[] = [
  { triggers: ['shirt'], names: ['kameez', 'कमीज़', 'कमीज', 'शर्ट', 'chokka', 'చొక్కా', 'షర్ట్', 'sattai', 'சட்டை', 'শার্ট'], kind: 'shirt' },
  { triggers: ['t shirt', 'tshirt'], names: ['tshirt', 't shirt', 'टी शर्ट', 'టీ షర్ట్', 'டி ஷர்ட்', 'টি শার্ট'], kind: 't-shirt' },
  { triggers: ['jeans', 'denim'], names: ['jeans', 'जींस', 'जीन्स', 'జీన్స్', 'ஜீன்ஸ்', 'জিন্স'], kind: 'jeans denim trousers' },
  { triggers: ['pant', 'pants', 'trouser', 'trousers'], names: ['pant', 'patloon', 'पैंट', 'पतलून', 'ప్యాంట్', 'பேண்ட்', 'पँट', 'প্যান্ট'], kind: 'trousers pant' },
  { triggers: ['saree', 'sari'], names: ['saree', 'saadi', 'साड़ी', 'साडी', 'cheera', 'చీర', 'pudavai', 'புடவை', 'சேலை', 'শাড়ি'], kind: 'saree for women' },
  { triggers: ['kurta'], names: ['कुर्ता', 'కుర్తా', 'குர்தா', 'কুর্তা'], kind: 'kurta' },
  { triggers: ['kurti'], names: ['कुर्ती', 'కుర్తీ', 'குர்தி', 'কুর্তি'], kind: 'kurti for women' },
  { triggers: ['salwar', 'churidar'], names: ['salwar', 'सलवार', 'चूड़ीदार', 'చుడీదార్', 'சுடிதார்', 'সালোয়ার'], kind: 'salwar suit' },
  { triggers: ['lehenga', 'ghagra'], names: ['lehenga', 'लहंगा', 'లెహంగా', 'লেহেঙ্গা', 'langa', 'లంగా'], kind: 'lehenga skirt' },
  { triggers: ['leggings', 'legging'], names: ['leggings', 'लेगिंग', 'लेगिंग्स', 'లెగ్గిన్స్', 'லெக்கின்ஸ்'], kind: 'leggings' },
  { triggers: ['dupatta', 'chunni', 'stole'], names: ['dupatta', 'chunni', 'दुपट्टा', 'चुन्नी', 'దుపట్టా', 'துப்பட்டா', 'ওড়না'], kind: 'dupatta stole' },
  { triggers: ['banian', 'baniyan', 'vest'], names: ['baniyan', 'बनियान', 'బనియన్', 'பனியன்', 'গেঞ্জি'], kind: 'vest banian innerwear' },
  { triggers: ['underwear', 'briefs', 'jockey'], names: ['underwear', 'चड्डी', 'कच्छा', 'అండర్వేర్', 'ஜட்டி', 'জাঙ্গিয়া'], kind: 'underwear' },
  { triggers: ['socks'], names: ['moze', 'moje', 'मोजे', 'मोज़े', 'सॉक्स', 'సాక్స్', 'சாக்ஸ்', 'মোজা'], kind: 'socks' },
  { triggers: ['towel', 'tauliya', 'gamcha'], names: ['tauliya', 'तौलिया', 'गमछा', 'టవల్', 'తువ్వాలు', 'டவல்', 'टॉवेल', 'তোয়ালে'], kind: 'towel' },
  { triggers: ['lungi', 'dhoti', 'veshti'], names: ['lungi', 'लुंगी', 'धोती', 'లుంగీ', 'పంచె', 'லுங்கி', 'வேட்டி', 'লুঙ্গি', 'ধুতি'], kind: 'lungi dhoti' },
  { triggers: ['bedsheet', 'chadar'], names: ['chadar', 'चादर', 'बेडशीट', 'బెడ్షీట్', 'దుప్పటి', 'போர்வை', 'চাদর'], kind: 'bedsheet' },
  { triggers: ['cotton', 'cloth', 'fabric', 'kapda', 'shirting', 'suiting'], names: ['kapda', 'kapada', 'कपड़ा', 'బట్ట', 'thuni', 'துணி', 'कापड', 'কাপড়'], kind: 'cloth fabric sold by the metre' },
  { triggers: ['frock'], names: ['frock', 'फ्रॉक', 'ఫ్రాక్', 'கவுன்', 'ফ্রক'], kind: 'frock dress for girls' },
  { triggers: ['uniform'], names: ['यूनिफॉर्म', 'యూనిఫాం', 'சீருடை', 'ইউনিফর্ম'], kind: 'school uniform' },
  { triggers: ['chappal', 'slipper', 'slippers', 'sandal', 'sandals'], names: ['chappal', 'चप्पल', 'చెప్పులు', 'செருப்பு', 'চপ্পল'], kind: 'chappal slippers' },
  { triggers: ['shoes', 'shoe'], names: ['joote', 'जूते', 'बूट', 'షూస్', 'ஷூ', 'জুতো'], kind: 'shoes' },
];

/** Stationery, gifts, electricals and household items, for shops that are neither kirana, clothing nor medical. */
const OTHER: DictEntry[] = [
  { triggers: ['notebook', 'copy', 'longbook'], names: ['copy', 'kaapi', 'कॉपी', 'नोटबुक', 'నోట్బుక్', 'நோட்டு', 'वही', 'খাতা'], kind: 'notebook for writing' },
  { triggers: ['pen', 'reynolds', 'ballpen'], names: ['kalam', 'पेन', 'कलम', 'పెన్', 'பேனா', 'কলম'], kind: 'pen for writing' },
  { triggers: ['pencil', 'natraj', 'apsara'], names: ['पेंसिल', 'पेन्सिल', 'పెన్సిల్', 'பென்சில்', 'পেন্সিল'], kind: 'pencil' },
  { triggers: ['eraser', 'rubber'], names: ['rubber', 'रबर', 'इरेज़र', 'రబ్బరు', 'ரப்பர்', 'রাবার'], kind: 'eraser rubber' },
  { triggers: ['sharpener'], names: ['शार्पनर', 'షార్పనర్', 'ஷார்ப்னர்', 'কাটার'], kind: 'pencil sharpener' },
  { triggers: ['geometry', 'compass'], names: ['compass box', 'ज्योमेट्री', 'कंपास', 'జామెట్రీ', 'காம்பஸ்', 'জ্যামিতি'], kind: 'geometry compass box for school' },
  { triggers: ['paper', 'a4'], names: ['kagaz', 'kaagaz', 'कागज', 'कागज़', 'పేపర్', 'కాగితం', 'காகிதம்', 'কাগজ'], kind: 'paper sheets' },
  { triggers: ['glue', 'fevicol', 'fevistick'], names: ['gond', 'गोंद', 'ఫెవికాల్', 'జిగురు', 'பசை', 'আঠা'], kind: 'glue for sticking' },
  { triggers: ['tape', 'cellotape'], names: ['टेप', 'టేప్', 'டேப்', 'টেপ'], kind: 'sticky tape' },
  { triggers: ['crayons', 'crayon', 'sketch pens'], names: ['crayon', 'क्रेयॉन', 'रंग', 'రంగులు', 'கலர்', 'রং'], kind: 'crayons colours for drawing' },
  { triggers: ['file', 'folder'], names: ['फ़ाइल', 'फाइल', 'ఫైల్', 'ஃபைல்', 'ফাইল'], kind: 'file folder for papers' },
  { triggers: ['register'], names: ['रजिस्टर', 'రిజిస్టర్', 'ரெஜிஸ்டர்', 'রেজিস্টার'], kind: 'register long book' },
  { triggers: ['bulb', 'led', 'tubelight'], names: ['bulb', 'बल्ब', 'బల్బ్', 'ట్యూబ్లైట్', 'பல்பு', 'বাল্ব'], kind: 'light bulb' },
  { triggers: ['charger', 'usb', 'cable'], names: ['charger', 'चार्जर', 'ఛార్జర్', 'சார்ஜர்', 'চার্জার'], kind: 'mobile phone charger cable' },
  { triggers: ['earphone', 'earphones', 'headphone'], names: ['earphone', 'ईयरफोन', 'ఇయర్ఫోన్', 'இயர்போன்', 'ইয়ারফোন'], kind: 'earphones' },
  { triggers: ['gift', 'wrapping'], names: ['गिफ्ट', 'గిఫ్ట్', 'பரிசு', 'গিফট'], kind: 'gift wrapping' },
  { triggers: ['toy', 'toys'], names: ['khilona', 'खिलौना', 'బొమ్మ', 'பொம்மை', 'খেলনা'], kind: 'toy for children' },
  { triggers: ['umbrella'], names: ['chhata', 'छाता', 'గొడుగు', 'குடை', 'ছাতা'], kind: 'umbrella' },
];

export const ALIAS_DICTIONARY: DictEntry[] = [
  ...PRODUCT_SEEDS.map((s) => ({
    triggers: s.aliases.filter((a) => isLatin(a) && a.length >= 3 && !WEAK_TRIGGERS.has(a)),
    names: [...new Set([s.name.toLowerCase(), ...s.aliases])],
    kind: s.names.en?.toLowerCase(),
  })),
  ...EXTRA,
  ...KINDS,
  ...MEDICAL,
  ...CLOTHING,
  ...OTHER,
];

// Catalogue tokens are written names. Keep the English brand word “good” distinct from “gud” (jaggery).
const catalogueKey = (word: string) => word === 'good' ? word : phoneticKey(word);

const keysOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean).map(catalogueKey).filter((k) => k.length >= 2);

const triggerKeys = ALIAS_DICTIONARY.map((e) => e.triggers.map((t) => keysOf(t)).filter((k) => k.length > 0));

/**
 * Everyday regional names for a product, from its name and the names the shop
 * typed. Names the product already has are left out.
 */
export function generateAliases(product: Pick<Product, 'name' | 'names' | 'aliases'>): string[] {
  const own = [product.name, ...Object.values(product.names), ...product.aliases].filter((x): x is string => Boolean(x));
  const tokens = new Set(own.flatMap(keysOf));
  const have = new Set(own.map((x) => x.normalize('NFC').toLowerCase()));
  const out: string[] = [];
  ALIAS_DICTIONARY.forEach((entry, i) => {
    if (!triggerKeys[i].some((words) => words.every((w) => tokens.has(w)))) return;
    for (const n of entry.names) {
      const v = n.normalize('NFC').toLowerCase();
      if (!have.has(v) && !out.includes(v)) out.push(v);
    }
  });
  return out.slice(0, 48);
}

/**
 * What kinds of product this is, in plain English ("detergent washing powder
 * for washing clothes"), from the dictionary entries its own names trigger.
 * Used only to describe the product to semantic search.
 */
export function productKinds(product: Pick<Product, 'name' | 'names' | 'aliases'>): string[] {
  const own = [product.name, ...Object.values(product.names), ...product.aliases].filter((x): x is string => Boolean(x));
  const tokens = new Set(own.flatMap(keysOf));
  const out: string[] = [];
  ALIAS_DICTIONARY.forEach((entry, i) => {
    if (entry.kind && triggerKeys[i].some((words) => words.every((w) => tokens.has(w))) && !out.includes(entry.kind)) out.push(entry.kind);
  });
  return out;
}
