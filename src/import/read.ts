/**
 * Reading a shop's file into rows of text cells. CSV is parsed here; Excel
 * files are read with SheetJS, loaded only when an Excel file is chosen.
 */

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 10_000;

export class ImportFileError extends Error {}

/** RFC 4180 CSV with quoted fields, "" escapes, CRLF, a BOM, and comma, semicolon or tab separators. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, '');
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const counts = { ',': 0, ';': 0, '\t': 0 } as Record<string, number>;
  let q = false;
  for (const ch of firstLine) {
    if (ch === '"') q = !q;
    else if (!q && ch in counts) counts[ch]++;
  }
  const sep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const EXCEL = /\.(xlsx|xlsm|xls|ods)$/i;

/** Read a chosen file into text rows (first sheet for Excel). Throws ImportFileError with a plain reason. */
export async function readRows(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE_BYTES) throw new ImportFileError('This file is larger than 5 MB. Split it into smaller files.');
  if (!EXCEL.test(file.name) && !/\.(csv|tsv|txt)$/i.test(file.name)) throw new ImportFileError('Choose an Excel (.xlsx, .xls) or CSV file.');
  let rows: string[][];
  if (EXCEL.test(file.name)) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', dense: true });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) throw new ImportFileError('This file has no sheets.');
    rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '', blankrows: true }).map((r) => r.map((c) => String(c ?? '')));
  } else {
    rows = parseCsv(await file.text());
  }
  while (rows.length && rows[rows.length - 1].every((c) => !c.trim())) rows.pop();
  if (!rows.length) throw new ImportFileError('This file is empty.');
  if (rows.length > MAX_ROWS + 1) throw new ImportFileError(`This file has ${rows.length - 1} rows. Import up to ${MAX_ROWS.toLocaleString('en-IN')} at a time.`);
  return rows;
}

/** Quote a value for CSV output. */
export function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return `\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Template shops can fill in Excel or Google Sheets. */
export function templateCsv(): string {
  return toCsv([
    ['Product name', 'Selling price', 'Unit', 'Purchase price', 'Opening stock', 'Category', 'Brand', 'Other names', 'Barcode', 'GST %'],
    ['Sona Masoori Rice', 60, 'kg', 52, 100, 'Grains', '', 'chawal, biyyam', '', 5],
    ['Basmati Rice', 120, 'kg', 98, 40, 'Grains', 'India Gate', '', '', 5],
    ['Toor Dal', 140, 'kg', 120, 50, 'Pulses', '', 'arhar, pappu', '', 5],
    ['Sunflower Oil 1L', 165, 'piece', 150, 24, 'Oil', 'Fortune', 'tel', '', 5],
    ['Parle-G Biscuit', 10, 'packet', 8.5, 120, 'Snacks', 'Parle', 'biscuit', '', 18],
  ]);
}
