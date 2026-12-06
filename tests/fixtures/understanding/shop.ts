import { generateAliases } from '../../../src/domain/aliases';
import { emptyDraft } from '../../../src/domain/billing';
import type { AppData, Customer, Lang, LedgerEntry, Product, Unit } from '../../../src/types';

/**
 * The shop used by the understanding benchmark (cases.dev.json, cases.test.json).
 *
 * 60 products named the way a kirana owner types them when importing a list
 * (brands, English or Hindi names, no hand-written aliases). Regional names come
 * only from the app's own grocery dictionary (generateAliases), exactly as an
 * imported catalogue gets them. 10 customers, some with udhaar.
 */

const DAY = 86_400_000;

// [id, name, unit, rate in ₹, category]
const PRODUCTS: [string, string, Unit, number, string][] = [
  ['p_daal', 'Toor Dal', 'kg', 140, 'Pulses'],
  ['p_moong', 'Moong Dal', 'kg', 120, 'Pulses'],
  ['p_chana', 'Chana Dal', 'kg', 90, 'Pulses'],
  ['p_rajma', 'Rajma', 'kg', 150, 'Pulses'],
  ['p_rice', 'Sona Masoori Rice', 'kg', 60, 'Rice & flour'],
  ['p_basmati', 'Basmati Rice', 'kg', 110, 'Rice & flour'],
  ['p_atta', 'Aashirvaad Atta', 'kg', 50, 'Rice & flour'],
  ['p_maida', 'Maida', 'kg', 40, 'Rice & flour'],
  ['p_besan', 'Besan', 'kg', 90, 'Rice & flour'],
  ['p_sooji', 'Sooji', 'kg', 45, 'Rice & flour'],
  ['p_poha', 'Poha', 'kg', 60, 'Rice & flour'],
  ['p_sugar', 'Sugar', 'kg', 45, 'Staples'],
  ['p_jaggery', 'Jaggery', 'kg', 70, 'Staples'],
  ['p_salt', 'Tata Salt', 'packet', 28, 'Staples'],
  ['p_oil', 'Fortune Sunflower Oil', 'l', 150, 'Oil & ghee'],
  ['p_mustard_oil', 'Mustard Oil', 'l', 170, 'Oil & ghee'],
  ['p_ghee', 'Amul Ghee', 'l', 600, 'Oil & ghee'],
  ['p_tea', 'Red Label Tea', 'packet', 130, 'Beverages'],
  ['p_coffee', 'Bru Coffee', 'packet', 120, 'Beverages'],
  ['p_milk', 'Amul Milk', 'packet', 30, 'Dairy'],
  ['p_curd', 'Curd', 'packet', 35, 'Dairy'],
  ['p_butter', 'Amul Butter', 'packet', 58, 'Dairy'],
  ['p_paneer', 'Paneer', 'packet', 90, 'Dairy'],
  ['p_bread', 'Bread', 'packet', 45, 'Bakery'],
  ['p_eggs', 'Eggs', 'dozen', 84, 'Dairy'],
  ['p_parleg', 'Parle-G', 'packet', 10, 'Snacks'],
  ['p_goodday', 'Good Day', 'packet', 30, 'Snacks'],
  ['p_maggi', 'Maggi Noodles', 'packet', 14, 'Snacks'],
  ['p_chips', 'Lays Chips', 'packet', 20, 'Snacks'],
  ['p_bhujia', 'Haldiram Bhujia', 'packet', 55, 'Snacks'],
  ['p_turmeric', 'Haldi Powder', 'packet', 40, 'Masala'],
  ['p_chilli', 'Lal Mirch Powder', 'packet', 50, 'Masala'],
  ['p_jeera', 'Jeera', 'packet', 60, 'Masala'],
  ['p_garam', 'Garam Masala', 'packet', 70, 'Masala'],
  ['p_rai', 'Rai', 'packet', 25, 'Masala'],
  ['p_potato', 'Aloo', 'kg', 30, 'Vegetables'],
  ['p_onion', 'Pyaaz', 'kg', 40, 'Vegetables'],
  ['p_tomato', 'Tamatar', 'kg', 40, 'Vegetables'],
  ['p_ginger', 'Adrak', 'kg', 160, 'Vegetables'],
  ['p_garlic', 'Lahsun', 'kg', 200, 'Vegetables'],
  ['p_green_chilli', 'Hari Mirch', 'kg', 80, 'Vegetables'],
  ['p_lemon', 'Nimbu', 'piece', 5, 'Vegetables'],
  ['p_banana', 'Kela', 'dozen', 60, 'Fruit'],
  ['p_lux', 'Lux Soap', 'piece', 35, 'Personal care'],
  ['p_dettol', 'Dettol Handwash', 'piece', 99, 'Personal care'],
  ['p_surf', 'Surf Excel', 'packet', 120, 'Household'],
  ['p_vim', 'Vim Bar', 'piece', 20, 'Household'],
  ['p_colgate', 'Colgate Toothpaste', 'piece', 55, 'Personal care'],
  ['p_brush', 'Toothbrush', 'piece', 25, 'Personal care'],
  ['p_shampoo', 'Clinic Plus Shampoo', 'packet', 2, 'Personal care'],
  ['p_coconut_oil', 'Parachute Coconut Oil', 'piece', 90, 'Personal care'],
  ['p_agarbatti', 'Agarbatti', 'packet', 30, 'Pooja'],
  ['p_matchbox', 'Matchbox', 'piece', 2, 'Household'],
  ['p_candle', 'Candle', 'piece', 10, 'Household'],
  ['p_harpic', 'Harpic', 'piece', 95, 'Household'],
  ['p_mosquito', 'Good Knight Refill', 'piece', 85, 'Household'],
  ['p_battery', 'Eveready Battery', 'piece', 20, 'Household'],
  ['p_pads', 'Whisper Pads', 'packet', 45, 'Personal care'],
  ['p_cola', 'Coca Cola', 'piece', 40, 'Beverages'],
  ['p_water', 'Bisleri Water', 'piece', 20, 'Beverages'],
];

const CUSTOMERS: [string, string, number][] = [
  ['cust_ramesh', 'Ramesh', 250],
  ['cust_sunita', 'Sunita', 120],
  ['cust_imran', 'Imran', 0],
  ['cust_lakshmi', 'Lakshmi', 900],
  ['cust_murugan', 'Murugan', 340],
  ['cust_venkat', 'Venkat', 410],
  ['cust_ganesh', 'Ganesh', 0],
  ['cust_sourav', 'Sourav', 600],
  ['cust_priya', 'Priya', 75],
  ['cust_ayesha', 'Ayesha', 520],
];

export const PRODUCT_IDS = new Set(PRODUCTS.map((p) => p[0]));
export const CUSTOMER_IDS = new Set(CUSTOMERS.map((c) => c[0]));

export function benchShop(lang: Lang, now = 1_000): AppData {
  const products: Product[] = PRODUCTS.map(([id, name, unit, rate, category], i) => {
    const base = { name, names: {}, aliases: [] as string[] };
    const autoAliases = generateAliases(base);
    return { id, code: `P${String(i + 1).padStart(3, '0')}`, ...base, unit, ratePaise: rate * 100, category, updatedAt: now - DAY, ...(autoAliases.length ? { autoAliases } : {}) };
  });
  const customers: Customer[] = CUSTOMERS.map(([id, name]) => ({ id, name, phone: null, createdAt: now - 30 * DAY }));
  const ledger: LedgerEntry[] = CUSTOMERS.filter((c) => c[2] > 0).map(([id, , bal]) => ({ id: `led_${id}`, customerId: id, kind: 'opening', amountPaise: bal * 100, note: 'Opening balance', createdAt: now - 10 * DAY }));
  return {
    version: 3,
    settings: { shopName: 'Benchmark Kirana', lang, speak: false, onboarded: true, demoMode: false },
    products,
    customers,
    bills: [],
    ledger,
    payments: [],
    draft: emptyDraft(now),
    draftHistory: [],
    billCounter: 0,
    priceHistory: [],
    movements: [],
    importJobs: [],
    learned: [],
  };
}
