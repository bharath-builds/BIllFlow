import type { BillItem, Lang, Product, ShopCategory } from '../types';
import { productName } from './catalog';

/**
 * The four kinds of shop BillFlow understands: each has its own sample shop,
 * everyday vocabulary, units and example sentences. Older shop types map to the
 * closest one (a general store is a kirana; a stationery shop is "other").
 */
export type Business = 'grocery' | 'clothing' | 'medical' | 'other';

export const BUSINESSES: Business[] = ['grocery', 'clothing', 'medical', 'other'];

export function businessOf(category: ShopCategory | null | undefined): Business {
  switch (category) {
    case 'clothing':
      return 'clothing';
    case 'medical':
      return 'medical';
    case 'other':
    case 'stationery':
      return 'other';
    default:
      return 'grocery';
  }
}

/** Clothing and other shops sell in sizes and colours ("shirt XL", "blue pen"); kirana and medical do not. */
export const usesVariants = (b: Business) => b === 'clothing' || b === 'other';

/** A bill line's name with its size or colour: "Shirt (XL, blue)". */
export function lineName(item: Pick<BillItem, 'productId' | 'name' | 'variant'>, product: Pick<Product, 'name' | 'names'> | undefined, lang: Lang): string {
  const base = product ? productName(product, lang) : item.name;
  return item.variant ? `${base} (${item.variant})` : base;
}
