import type { BillItem, Lang, Product } from '../types';
import { newId } from '../utils/id';

/**
 * Remember confirmed rates after a bill is saved. Items flagged uncertain are
 * skipped so a mis-heard price never overwrites the shop's memory. Items that
 * are not in the catalogue yet are added as new products.
 */
export function rememberRates(products: Product[], items: BillItem[], now: number): Product[] {
  const next = products.map((p) => ({ ...p }));
  for (const item of items) {
    if (item.uncertain) continue;
    if (item.productId) {
      const p = next.find((x) => x.id === item.productId);
      if (p && p.unit === item.unit && p.ratePaise !== item.ratePaise) {
        p.ratePaise = item.ratePaise;
        p.updatedAt = now;
      } else if (p && p.ratePaise === null) {
        p.ratePaise = item.ratePaise;
        p.updatedAt = now;
      }
      continue;
    }
    const name = item.name.trim();
    if (!name) continue;
    const exists = next.find((p) => p.name.toLowerCase() === name.toLowerCase() || p.aliases.includes(name.toLowerCase()));
    if (exists) {
      exists.ratePaise = item.ratePaise;
      exists.updatedAt = now;
      continue;
    }
    next.push({
      id: newId('prod'),
      name: name.charAt(0).toUpperCase() + name.slice(1),
      names: {},
      aliases: [name.toLowerCase()],
      unit: item.unit,
      ratePaise: item.ratePaise,
      updatedAt: now,
    });
  }
  return next;
}

export function productName(product: Pick<Product, 'name' | 'names'>, lang: Lang): string {
  return product.names[lang] ?? product.name;
}

export function searchProducts(products: Product[], query: string): Product[] {
  const q = query.trim().toLowerCase();
  if (!q) return products;
  return products.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      Object.values(p.names).some((n) => n?.toLowerCase().includes(q)) ||
      p.aliases.some((a) => a.includes(q)),
  );
}
