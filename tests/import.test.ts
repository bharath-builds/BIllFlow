import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { fromRows, toRows } from '../src/cloud/mapping';
import { createProduct, updateProduct } from '../src/domain/catalog';
import { stockOf } from '../src/domain/inventory';
import { createEmptyData } from '../src/data/seed';
import { detectHeaderRow, mappingErrors, suggestMapping, type Mapping } from '../src/import/fields';
import { applyImport, planImport, problemReportCsv, type DuplicatePolicy } from '../src/import/plan';
import { ImportFileError, parseCsv, readRows, templateCsv } from '../src/import/read';
import { asciiDigits, parsePaise, parseQty, parseUnit } from '../src/import/values';
import { emptyContext, runText } from '../src/state/executor';
import type { AppData } from '../src/types';

const base = () => createEmptyData(1_000, { shopName: 'Test', lang: 'hi', speak: false, onboarded: true, demoMode: false });

function plan(data: AppData, csv: string, policy: DuplicatePolicy = 'skip', mapping?: Mapping) {
  const rows = parseCsv(csv);
  const header = detectHeaderRow(rows);
  const m = mapping ?? suggestMapping(rows[header]);
  return { rows, header, mapping: m, plan: planImport(data, rows, header, m, policy) };
}

async function run(data: AppData, csv: string, policy: DuplicatePolicy = 'skip') {
  const p = plan(data, csv, policy);
  const out = await applyImport(data, p.plan, 'products.csv', 2_000);
  return { ...p, ...out };
}

const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

describe('reading cells', () => {
  it('reads rupee amounts the way shops write them', () => {
    expect(parsePaise('₹1,200')).toEqual({ ok: true, value: 120_000 });
    expect(parsePaise('Rs. 60/-')).toEqual({ ok: true, value: 6_000 });
    expect(parsePaise('60/kg')).toEqual({ ok: true, value: 6_000 });
    expect(parsePaise('42.50')).toEqual({ ok: true, value: 4_250 });
    expect(parsePaise('५०')).toEqual({ ok: true, value: 5_000 });
    expect(parsePaise('')).toEqual({ ok: true, value: null });
    expect(parsePaise('-5').ok).toBe(false);
    expect(parsePaise('sixty').ok).toBe(false);
    expect(parsePaise('1.234').ok).toBe(false);
  });

  it('reads units, quantities and digits in Indian scripts', () => {
    expect(asciiDigits('౧౨౩ ௪ ৫')).toBe('123 4 5');
    expect(parseUnit('Kgs')).toEqual({ ok: true, value: { unit: 'kg' } });
    expect(parseUnit('किलो')).toEqual({ ok: true, value: { unit: 'kg' } });
    expect(parseUnit('500 g')).toEqual({ ok: true, value: { unit: 'packet', packSize: '500 g' } });
    expect(parseUnit('1 L')).toEqual({ ok: true, value: { unit: 'l' } });
    expect(parseUnit('bundle').ok).toBe(false);
    expect(parseQty('25 kg')).toEqual({ ok: true, value: { qtyMilli: 25_000, unit: 'kg' } });
    expect(parseQty('2.5')).toEqual({ ok: true, value: { qtyMilli: 2_500 } });
    expect(parseQty('-3').ok).toBe(false);
  });

  it('parses CSV with quotes, commas inside cells, CRLF, a BOM and semicolons', () => {
    expect(parseCsv('\ufeffName,Other names\r\nRice,"chawal, biyyam"\r\n"Say ""hi""",x\r\n')).toEqual([
      ['Name', 'Other names'],
      ['Rice', 'chawal, biyyam'],
      ['Say "hi"', 'x'],
    ]);
    expect(parseCsv('Name;Price\nRice;60')).toEqual([['Name', 'Price'], ['Rice', '60']]);
  });
});

describe('column mapping', () => {
  it('recognises headings in English and Indian languages', () => {
    expect(suggestMapping(['Item Name', 'MRP (₹)', 'UOM', 'Cost Price', 'Opening Stock', 'Company', 'Barcode', 'GST %'])).toEqual([
      'name', 'price', 'unit', 'cost', 'stock', 'brand', 'barcode', 'tax',
    ]);
    expect(suggestMapping(['सामान', 'दाम', 'इकाई'])).toEqual(['name', 'price', 'unit']);
    expect(suggestMapping(['వస్తువు', 'ధర'])).toEqual(['name', 'price']);
    expect(suggestMapping(['பொருள்', 'விலை'])).toEqual(['name', 'price']);
    // The same field twice: only the first column gets it.
    expect(suggestMapping(['Product', 'Item', 'Rate'])).toEqual(['name', null, 'price']);
  });

  it('finds the heading row below a title', () => {
    const rows = parseCsv('Sharma Kirana price list,,\nApril 2026,,\nItem,Rate,Unit\nRice,60,kg');
    expect(detectHeaderRow(rows)).toBe(2);
  });

  it('refuses a mapping with no name column or a field chosen twice', () => {
    expect(mappingErrors(['price', 'unit'])).toEqual(['Choose which column has the product name.']);
    expect(mappingErrors(['name', 'price', 'price'])[0]).toMatch(/Selling price is chosen for 2 columns/);
    expect(mappingErrors(['name', null, 'price'])).toEqual([]);
  });

  it('warns when a mapped column does not hold what it says (bad mapping)', () => {
    const csv = 'Name,Category,Brand\nRice,Grains,India Gate\nDal,Pulses,Tata\nSalt,Grocery,Tata\nOil,Oil,Fortune';
    // The shop picks "Category" as the price by mistake.
    const p = plan(base(), csv, 'skip', ['name', 'price', 'brand']);
    expect(p.plan.columnWarnings[0]).toMatch(/Selling price.*4 of 4/);
    expect(p.plan.counts.error).toBe(4);
    expect(p.plan.counts.create).toBe(0);
  });
});

describe('planning and importing', () => {
  it('imports the template exactly, with opening stock as movements and first prices recorded', async () => {
    const r = await run(base(), templateCsv());
    expect(r.plan.counts).toEqual({ create: 5, update: 0, skip: 0, error: 0, empty: 0 });
    expect(r.summary.job).toMatchObject({ totalRows: 5, created: 5, updated: 0, skipped: 0, failed: 0, empty: 0 });
    const rice = r.data.products.find((p) => p.name === 'Sona Masoori Rice')!;
    expect(rice).toMatchObject({ code: 'P001', unit: 'kg', ratePaise: 6_000, costPaise: 5_200, trackStock: true, taxRateBp: 500, aliases: ['chawal', 'biyyam'] });
    expect(stockOf(r.data.movements, rice.id)).toBe(100_000);
    expect(r.data.movements.filter((m) => m.kind === 'opening')).toHaveLength(5);
    expect(r.data.movements.every((m) => m.importJobId === r.summary.job.id)).toBe(true);
    expect(r.data.priceHistory.filter((c) => c.productId === rice.id).map((c) => [c.kind, c.oldPaise, c.newPaise, c.source])).toEqual([
      ['selling', null, 6_000, 'import'],
      ['purchase', null, 5_200, 'import'],
    ]);
    expect(r.data.products.map((p) => p.code)).toEqual(['P001', 'P002', 'P003', 'P004', 'P005']);
  });

  it('skips empty rows and counts them; every row is accounted for exactly once', async () => {
    const csv = 'Name,Price\nRice,60\n,\n   ,  \nDal,90\n\nSalt,25\n';
    const r = await run(base(), csv);
    expect(r.plan.counts).toEqual({ create: 3, update: 0, skip: 0, error: 0, empty: 3 });
    expect(r.summary.job.totalRows).toBe(6);
    expect(total(r.plan.counts)).toBe(r.summary.job.totalRows);
    expect(r.data.products).toHaveLength(3);
  });

  it('rejects negative and unreadable prices and stock, naming the row and the reason', async () => {
    const csv = 'Name,Price,Stock,Cost\nRice,-60,10,50\nDal,ninety,,\nSalt,25,-4,\nOil,140,5,-1\nX,10,,\n,50,,\nSugar,45,abc,\nAtta,40,10,35';
    const r = await run(base(), csv);
    expect(r.plan.counts).toEqual({ create: 1, update: 0, skip: 0, error: 7, empty: 0 });
    const errs = r.plan.rows.filter((x) => x.action === 'error').map((x) => [x.line, x.errors[0]]);
    expect(errs).toEqual([
      [2, 'Selling price: “-60” is negative'],
      [3, 'Selling price: “ninety” is not an amount'],
      [4, 'Opening stock: stock “-4” is negative'],
      [5, 'Purchase price: “-1” is negative'],
      [6, 'Name “X” is too short'],
      [7, 'Product name is empty'],
      [8, 'Opening stock: “abc” is not a quantity'],
    ]);
    expect(r.data.products.map((p) => p.name)).toEqual(['Atta']);
    const report = problemReportCsv(r.plan, r.rows[0]);
    expect(report.split('\r\n').filter(Boolean)).toHaveLength(8);
    expect(report).toContain('2,Not imported,Selling price: “-60” is negative,Rice,-60,10,50');
  });

  it('a product with no price is allowed; the assistant asks its price at the first sale', async () => {
    const r = await run(base(), 'Name,Price\nTamatar,\n');
    expect(r.plan.counts.create).toBe(1);
    expect(r.data.products[0].ratePaise).toBeNull();
    expect(runText({ data: r.data, ctx: emptyContext() }, 'tamatar 2 kilo', { now: 3_000 }).ctx.pending?.kind).toBe('need_rate');
  });

  it('duplicates inside the file: the first row wins, later ones are skipped with the row number', async () => {
    const r = await run(base(), 'Name,Price\nRice,60\nDal,90\nrice ,65\nRICE,70');
    expect(r.plan.counts).toEqual({ create: 2, update: 0, skip: 2, error: 0, empty: 0 });
    expect(r.plan.rows[2].warnings).toEqual(['Same name as row 2']);
    expect(r.data.products.find((p) => p.name === 'Rice')!.ratePaise).toBe(6_000);
  });

  describe('products already in the catalogue', () => {
    const existing = () => {
      let d = createProduct(base(), { name: 'Rice', unit: 'kg', ratePaise: 6_000, aliases: ['chawal'] }, 1_500).data;
      d = createProduct(d, { name: 'Dal', unit: 'kg', ratePaise: 9_000, aliases: [] }, 1_500).data;
      return d;
    };
    const csv = 'Name,Price,Stock,Brand\nRice,65,20,India Gate\nchawal,70,,\nOil,140,12,\n';

    it('skip: leaves them as they are', async () => {
      const r = await run(existing(), csv, 'skip');
      expect(r.plan.counts).toEqual({ create: 1, update: 0, skip: 2, error: 0, empty: 0 });
      expect(r.plan.existing).toBe(2);
      expect(r.data.products.find((p) => p.name === 'Rice')!.ratePaise).toBe(6_000);
    });

    it('update: changes the price with a history record and counts stock as an adjustment', async () => {
      const r = await run(existing(), csv, 'update');
      // "chawal" is Rice's other name, and Rice was already updated by row 2.
      expect(r.plan.counts).toEqual({ create: 1, update: 1, skip: 1, error: 0, empty: 0 });
      const rice = r.data.products.find((p) => p.name === 'Rice')!;
      expect(rice).toMatchObject({ ratePaise: 6_500, brand: 'India Gate', trackStock: true, aliases: ['chawal'] });
      const change = r.data.priceHistory.find((c) => c.productId === rice.id && c.source === 'import')!;
      expect(change).toMatchObject({ kind: 'selling', oldPaise: 6_000, newPaise: 6_500 });
      const adj = r.data.movements.find((m) => m.productId === rice.id)!;
      expect(adj).toMatchObject({ kind: 'adjustment', qtyMilli: 20_000 });
      // Re-import the same count: stock already matches, nothing new is recorded.
      const again = await run(r.data, 'Name,Stock\nRice,20', 'update');
      expect(again.data.movements.filter((m) => m.productId === rice.id)).toHaveLength(1);
    });

    it('variant: adds a separate product with a distinguishing name', async () => {
      const r = await run(existing(), csv, 'variant');
      expect(r.plan.counts).toEqual({ create: 3, update: 0, skip: 0, error: 0, empty: 0 });
      expect(r.data.products.map((p) => p.name)).toEqual(['Rice', 'Dal', 'Rice (India Gate)', 'chawal (new)', 'Oil']);
    });

    it('drops other names already used by another product instead of failing the row', async () => {
      const r = await run(existing(), 'Name,Other names\nBasmati,"chawal, basmati chawal"');
      expect(r.plan.counts.create).toBe(1);
      expect(r.data.products[2].aliases).toEqual(['basmati chawal']);
      expect(r.plan.rows[0].warnings[0]).toMatch(/“chawal” is already used/);
    });
  });

  it('5,000 rows: plans and imports with exact counts and real progress', async () => {
    const lines = ['Item Name,Selling Price,Unit,Opening Stock'];
    for (let i = 1; i <= 5_000; i++) {
      if (i % 500 === 0) lines.push(',,,'); // 10 empty
      else if (i % 250 === 0) lines.push(`Item ${i},-1,kg,5`); // 10 errors (250, 750, …)
      else if (i % 100 === 0) lines.push(`Item ${i - 1},10,kg,5`); // 40 in-file duplicates
      else lines.push(`Item ${i},${(i % 300) + 1}.50,kg,${i % 40}`);
    }
    const csv = lines.join('\n');
    const started = Date.now();
    const p = plan(base(), csv);
    expect(p.plan.counts).toEqual({ create: 4_940, update: 0, skip: 40, error: 10, empty: 10 });
    const progress: number[] = [];
    const out = await applyImport(base(), p.plan, 'big.csv', 2_000, (done) => progress.push(done));
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(out.data.products).toHaveLength(4_940);
    expect(out.summary.job).toMatchObject({ totalRows: 5_000, created: 4_940, skipped: 40, failed: 10, empty: 10 });
    expect(progress.length).toBeGreaterThan(10);
    expect(progress[progress.length - 1]).toBe(4_940);
    // Codes are unique and sequential.
    expect(new Set(out.data.products.map((x) => x.code)).size).toBe(4_940);
    expect(out.data.products[4_939].code).toBe('P4940');
    // Every product is stock-tracked; a counted stock of 0 needs no movement.
    expect(out.data.products.every((x) => x.trackStock)).toBe(true);
    const withStock = p.plan.rows.filter((r) => r.action === 'create' && r.stockMilli).length;
    expect(out.data.movements).toHaveLength(withStock);
    expect(withStock).toBeLessThan(4_940);
  }, 30_000);

  it('reads Excel files through SheetJS', async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Price list'],
      ['Product', 'Rate', 'Unit'],
      ['Rice', 60, 'kg'],
      ['Dal', 90.5, 'kg'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const rows = await readRows(new File([bytes], 'list.xlsx'));
    const header = detectHeaderRow(rows);
    expect(header).toBe(1);
    const p = planImport(base(), rows, header, suggestMapping(rows[header]), 'skip');
    expect(p.counts.create).toBe(2);
    expect(p.rows[1].input!.ratePaise).toBe(9_050);
  });

  it('refuses files that are too big, of the wrong type, or have too many rows', async () => {
    await expect(readRows(new File(['x'.repeat(5 * 1024 * 1024 + 1)], 'a.csv'))).rejects.toThrow(ImportFileError);
    await expect(readRows(new File(['x'], 'a.pdf'))).rejects.toThrow(/Excel/);
    await expect(readRows(new File(['Name\n' + 'a\n'.repeat(10_001)], 'a.csv'))).rejects.toThrow(/10,000/);
    await expect(readRows(new File(['\n\n'], 'a.csv'))).rejects.toThrow(/empty/);
  });
});

describe('price history and stock after import', () => {
  it('records manual price changes and stock sold on bills, and reverses stock with the bill', async () => {
    const r = await run(base(), 'Name,Price,Unit,Stock\nRice,60,kg,50');
    const rice = r.data.products[0];
    const edited = updateProduct(r.data, rice.id, { name: 'Rice', unit: 'kg', ratePaise: 6_500, aliases: [] }, 3_000);
    expect(edited.priceHistory.at(-1)).toMatchObject({ kind: 'selling', oldPaise: 6_000, newPaise: 6_500, source: 'manual' });
    let st = { data: edited, ctx: emptyContext() };
    for (const said of ['rice 500 gram', 'cash']) {
      const o = runText(st, said, { now: 4_000 });
      st = { data: o.data, ctx: o.ctx };
    }
    expect(st.data.bills).toHaveLength(1);
    expect(stockOf(st.data.movements, rice.id)).toBe(49_500);
    const { reverseBill } = await import('../src/domain/ledger');
    const back = reverseBill(st.data, st.data.bills[0].id, 5_000);
    expect(stockOf(back.movements, rice.id)).toBe(50_000);
    expect(back.movements.map((m) => m.kind)).toEqual(['opening', 'sale', 'sale_reversal']);
  });

  it('survives a cloud backup and restore', async () => {
    const r = await run(base(), templateCsv());
    const back = fromRows(toRows(r.data, 'shop'), r.data.settings, 9_000);
    expect(back.products).toEqual(r.data.products);
    expect(back.priceHistory).toEqual(r.data.priceHistory);
    expect(back.movements).toEqual(r.data.movements);
    expect(back.importJobs).toEqual(r.data.importJobs);
  });
});
