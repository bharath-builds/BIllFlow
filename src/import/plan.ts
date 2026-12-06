import { activeProducts, applyProductInput, buildProduct, CatalogError, initialPrices, nextProductCode, ownNames, validateProduct, type ProductInput } from '../domain/catalog';
import { diffPrices, movement, stockOf } from '../domain/inventory';
import type { AppData, ImportJob, PriceChange, Product, StockMovement, Unit } from '../types';
import { newId } from '../utils/id';
import { convertQty, formatQty, UNIT_LABEL } from '../utils/money';
import { FIELD_LABEL, type ImportField, type Mapping } from './fields';
import { cleanCell, parsePaise, parseQty, parseTax, parseUnit, splitNames } from './values';
import { toCsv } from './read';

/**
 * Catalogue import in two steps. `planImport` reads every row and decides what
 * would happen to it, without changing anything, so the shopkeeper sees exact
 * counts before importing. `applyImport` then carries out that plan in one
 * update: new products with their opening stock as movements, updated prices
 * as price-history records, and one import record for audit.
 */

/** What to do with a row whose product is already in the catalogue. */
export type DuplicatePolicy = 'skip' | 'update' | 'variant';

export type RowAction = 'create' | 'update' | 'skip' | 'error' | 'empty';

export interface PlannedRow {
  /** 1-based line number in the file, as a spreadsheet shows it. */
  line: number;
  cells: string[];
  action: RowAction;
  input?: ProductInput;
  /** Counted stock in the product's unit, when the file gives one. */
  stockMilli?: number | null;
  /** The catalogue product this row updates. */
  productId?: string;
  errors: string[];
  warnings: string[];
}

export interface ImportPlan {
  rows: PlannedRow[];
  counts: Record<RowAction, number>;
  /** Mapped columns that mostly failed to read: probably the wrong column. */
  columnWarnings: string[];
  /** Rows whose product already exists (whatever the policy). */
  existing: number;
}

const NUMERIC: ImportField[] = ['price', 'cost', 'stock', 'minStock', 'tax'];

const keyOf = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export function planImport(data: AppData, rows: string[][], headerRow: number, mapping: Mapping, policy: DuplicatePolicy): ImportPlan {
  const col = new Map<ImportField, number>();
  mapping.forEach((f, i) => f && col.set(f, i));
  const get = (cells: string[], f: ImportField) => (col.has(f) ? cleanCell(cells[col.get(f)!]) : '');

  // Names already in use: by an active product (owner id) or by an earlier row of this file (line).
  const owner = new Map<string, { productId?: string; line?: number }>();
  for (const p of activeProducts(data.products)) for (const n of ownNames(p)) if (!owner.has(n)) owner.set(n, { productId: p.id });
  const byId = new Map(data.products.map((p) => [p.id, p]));
  const updatedIds = new Set<string>();

  const numericTried = new Map<ImportField, number>();
  const numericFailed = new Map<ImportField, number>();
  const tally = (f: ImportField, ok: boolean, present: boolean) => {
    if (!present) return;
    numericTried.set(f, (numericTried.get(f) ?? 0) + 1);
    if (!ok) numericFailed.set(f, (numericFailed.get(f) ?? 0) + 1);
  };

  const planned: PlannedRow[] = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const cells = rows[r] ?? [];
    const row: PlannedRow = { line: r + 1, cells, action: 'create', errors: [], warnings: [] };
    planned.push(row);
    if (cells.every((c) => !cleanCell(c))) {
      row.action = 'empty';
      continue;
    }

    const name = get(cells, 'name');
    const price = parsePaise(get(cells, 'price'));
    const cost = parsePaise(get(cells, 'cost'));
    const unit = parseUnit(get(cells, 'unit'));
    const stock = parseQty(get(cells, 'stock'));
    const minStock = parseQty(get(cells, 'minStock'));
    const tax = parseTax(get(cells, 'tax'));
    tally('price', price.ok, Boolean(get(cells, 'price')));
    tally('cost', cost.ok, Boolean(get(cells, 'cost')));
    tally('stock', stock.ok, Boolean(get(cells, 'stock')));
    tally('minStock', minStock.ok, Boolean(get(cells, 'minStock')));
    tally('tax', tax.ok, Boolean(get(cells, 'tax')));

    if (!name) row.errors.push('Product name is empty');
    else if (name.length < 2) row.errors.push(`Name “${name}” is too short`);
    else if (name.length > 60) row.errors.push('Name is longer than 60 letters');
    for (const [label, p] of [['Selling price', price], ['Purchase price', cost], ['Opening stock', stock], ['Low-stock level', minStock], ['GST', tax]] as const) {
      if (!p.ok) row.errors.push(`${label}: ${p.reason}`);
    }
    if (price.ok && price.value !== null && price.value > 10_000_000) row.errors.push('Selling price is over ₹1,00,000');
    if (cost.ok && cost.value !== null && cost.value > 10_000_000) row.errors.push('Purchase price is over ₹1,00,000');

    let u: Unit = 'piece';
    if (!unit.ok) row.warnings.push(`${unit.reason}; sold per piece`);
    else if (unit.value) {
      u = unit.value.unit;
      if (unit.value.packSize) row.warnings.push(`Sold per pack (${unit.value.packSize})`);
    } else if (col.has('unit')) row.warnings.push('No unit; sold per piece');
    if (row.errors.length) {
      row.action = 'error';
      continue;
    }

    const toUnit = (q: { qtyMilli: number; unit?: Unit } | null, label: string): number | null => {
      if (!q) return null;
      if (!q.unit || q.unit === u) return q.qtyMilli;
      const c = convertQty(q.qtyMilli, q.unit, u);
      if (c === null) row.errors.push(`${label} is in ${UNIT_LABEL[q.unit]} but the product is sold per ${UNIT_LABEL[u]}`);
      return c;
    };
    const stockMilli = toUnit(stock.ok ? stock.value : null, 'Opening stock');
    const minStockMilli = toUnit(minStock.ok ? minStock.value : null, 'Low-stock level');
    if (row.errors.length) {
      row.action = 'error';
      continue;
    }

    let input: ProductInput = {
      name,
      unit: u,
      ratePaise: price.ok ? price.value : null,
      aliases: splitNames(get(cells, 'aliases')),
      costPaise: cost.ok ? cost.value : null,
      category: get(cells, 'category') || null,
      brand: get(cells, 'brand') || null,
      sku: get(cells, 'sku') || null,
      barcode: get(cells, 'barcode') || null,
      taxRateBp: tax.ok ? tax.value : null,
      minStockMilli,
    };
    try {
      input = validateProduct(input);
    } catch (e) {
      row.errors.push(e instanceof CatalogError ? `Not a valid product (${e.code.toLowerCase().replace('_', ' ')})` : 'Not a valid product');
      row.action = 'error';
      continue;
    }

    const found = owner.get(keyOf(input.name));
    if (found?.line !== undefined) {
      row.action = 'skip';
      row.warnings.push(`Same name as row ${found.line}`);
      continue;
    }
    if (found?.productId) {
      const existing = byId.get(found.productId)!;
      if (policy === 'skip' || (policy === 'update' && updatedIds.has(existing.id))) {
        row.action = 'skip';
        row.productId = existing.id;
        row.warnings.push(updatedIds.has(existing.id) ? 'Already updated by an earlier row' : `Already in your products as “${existing.name}”`);
        continue;
      }
      if (policy === 'update') {
        row.action = 'update';
        row.productId = existing.id;
        updatedIds.add(existing.id);
        const merged = mergeInput(existing, input, col);
        merged.aliases = merged.aliases.filter((a) => {
          const o = owner.get(a);
          if (o && o.productId !== existing.id) {
            row.warnings.push(`Other name “${a}” is already used; left out`);
            return false;
          }
          return true;
        });
        row.input = merged;
        for (const a of merged.aliases) if (!owner.has(a)) owner.set(a, { productId: existing.id });
        row.stockMilli = stockMilli;
        if (unit.ok && unit.value && u !== existing.unit) {
          row.warnings.push(`Unit stays ${UNIT_LABEL[existing.unit]}: changing it would change past quantities`);
          row.stockMilli = stockMilli === null ? null : convertQty(stockMilli, u, existing.unit);
          if (stockMilli !== null && row.stockMilli === null) row.warnings.push('Stock left unchanged: it cannot be converted');
        }
        continue;
      }
      // A variant with no unit in the file is sold like the product it varies.
      if (!(unit.ok && unit.value)) input = { ...input, unit: existing.unit };
      input = { ...input, name: variantName(input, existing, owner) };
      row.warnings.push(`Added as a separate product “${input.name}”`);
    }

    // Other names already used by another product are dropped, not imported twice.
    const kept: string[] = [];
    for (const a of input.aliases) {
      const o = owner.get(a);
      if (o) row.warnings.push(`Other name “${a}” is already used${o.line ? ` by row ${o.line}` : ''}; left out`);
      else kept.push(a);
    }
    input = { ...input, aliases: kept };
    row.input = input;
    row.stockMilli = stockMilli;
    for (const n of [input.name.toLowerCase(), ...kept]) owner.set(n, { line: row.line });
  }

  const counts: Record<RowAction, number> = { create: 0, update: 0, skip: 0, error: 0, empty: 0 };
  let existing = 0;
  for (const p of planned) {
    counts[p.action]++;
    if (p.productId) existing++;
  }
  const columnWarnings: string[] = [];
  for (const f of NUMERIC) {
    const tried = numericTried.get(f) ?? 0;
    const failed = numericFailed.get(f) ?? 0;
    if (tried >= 3 && failed / tried > 0.5) {
      columnWarnings.push(`Most values in the “${FIELD_LABEL[f]}” column could not be read (${failed} of ${tried}). Check that the right column is chosen.`);
    }
  }
  return { rows: planned, counts, columnWarnings, existing };
}

/** For an update, keep what the file leaves blank. Other names are added to the ones the product has. */
function mergeInput(p: Product, v: ProductInput, col: Map<ImportField, number>): ProductInput {
  const given = (f: ImportField) => col.has(f);
  return {
    name: p.name,
    unit: p.unit,
    ratePaise: given('price') && v.ratePaise !== null ? v.ratePaise : p.ratePaise,
    aliases: [...new Set([...p.aliases, ...v.aliases])].slice(0, 20),
    costPaise: given('cost') && v.costPaise != null ? v.costPaise : (p.costPaise ?? null),
    category: v.category ?? p.category ?? null,
    brand: v.brand ?? p.brand ?? null,
    sku: v.sku ?? p.sku ?? null,
    barcode: v.barcode ?? p.barcode ?? null,
    taxRateBp: v.taxRateBp ?? p.taxRateBp ?? null,
    minStockMilli: v.minStockMilli ?? p.minStockMilli ?? null,
  };
}

function variantName(v: ProductInput, existing: Product, owner: Map<string, unknown>): string {
  const tag = v.brand || v.sku || (v.unit !== existing.unit ? UNIT_LABEL[v.unit] : '') || 'new';
  let name = `${v.name} (${tag})`.slice(0, 60);
  for (let n = 2; owner.has(name.toLowerCase()); n++) name = `${v.name} (${tag} ${n})`.slice(0, 60);
  return name;
}

export interface ImportSummary {
  job: ImportJob;
  createdIds: string[];
  updatedIds: string[];
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Carry out a plan. Rows are processed in batches so the screen can show real
 * progress; the shop's data changes once, at the end, in a single update.
 */
export async function applyImport(
  data: AppData,
  plan: ImportPlan,
  fileName: string,
  now: number,
  onProgress?: (done: number, total: number) => void,
  batch = 250,
): Promise<{ data: AppData; summary: ImportSummary }> {
  const jobId = newId('import');
  const products = [...data.products];
  const index = new Map(products.map((p, i) => [p.id, i]));
  const prices: PriceChange[] = [];
  const moves: StockMovement[] = [];
  const createdIds: string[] = [];
  const updatedIds: string[] = [];
  let code = Number(nextProductCode(products).slice(1));
  const work = plan.rows.filter((r) => r.action === 'create' || r.action === 'update');

  for (let i = 0; i < work.length; i++) {
    const row = work[i];
    if (row.action === 'create') {
      let p = buildProduct(row.input!, `P${String(code++).padStart(3, '0')}`, now);
      if (row.stockMilli != null) p = { ...p, trackStock: true };
      products.push(p);
      index.set(p.id, products.length - 1);
      createdIds.push(p.id);
      prices.push(...initialPrices(p, 'import', now));
      if (row.stockMilli) moves.push(movement(p.id, 'opening', row.stockMilli, now, { importJobId: jobId, note: `Opening stock from ${fileName}` }));
    } else {
      const at = index.get(row.productId!)!;
      const before = products[at];
      let after = applyProductInput(before, row.input!, now);
      if (row.stockMilli != null) {
        after = { ...after, trackStock: true };
        const current = stockOf(data.movements, before.id);
        const diff = row.stockMilli - current;
        if (diff !== 0) {
          moves.push(movement(before.id, 'adjustment', diff, now, { importJobId: jobId, note: `Stock counted as ${formatQty(row.stockMilli)} ${UNIT_LABEL[before.unit]} in ${fileName}` }));
        }
      }
      products[at] = after;
      prices.push(...diffPrices([before], [after], 'import', now));
      updatedIds.push(before.id);
    }
    if ((i + 1) % batch === 0) {
      onProgress?.(i + 1, work.length);
      await tick();
    }
  }
  onProgress?.(work.length, work.length);

  const c = plan.counts;
  const job: ImportJob = {
    id: jobId,
    fileName,
    totalRows: plan.rows.length,
    created: c.create,
    updated: c.update,
    skipped: c.skip,
    failed: c.error,
    empty: c.empty,
    createdAt: now,
  };
  return {
    summary: { job, createdIds, updatedIds },
    data: {
      ...data,
      products,
      priceHistory: [...data.priceHistory, ...prices],
      movements: [...data.movements, ...moves],
      importJobs: [...data.importJobs, job],
    },
  };
}

/** The rows that were not imported, with the reason, as a CSV the shop can fix and import again. */
export function problemReportCsv(plan: ImportPlan, headers: string[]): string {
  const out: (string | number)[][] = [['Row', 'Result', 'Reason', ...headers]];
  for (const r of plan.rows) {
    if (r.action !== 'error' && r.action !== 'skip') continue;
    out.push([r.line, r.action === 'error' ? 'Not imported' : 'Skipped', [...r.errors, ...r.warnings].join('; '), ...r.cells]);
  }
  return toCsv(out);
}
