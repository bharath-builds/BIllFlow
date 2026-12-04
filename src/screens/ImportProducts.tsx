import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { PageHeader } from '../components/ui';
import { detectHeaderRow, FIELD_LABEL, FIELDS, mappingErrors, suggestMapping, type ImportField, type Mapping } from '../import/fields';
import { applyImport, planImport, problemReportCsv, type DuplicatePolicy, type ImportPlan, type ImportSummary } from '../import/plan';
import { ImportFileError, MAX_ROWS, readRows, templateCsv } from '../import/read';
import { cleanCell } from '../import/values';
import { getState, setImportedData, toast } from '../state/store';
import { navigate } from '../state/router';

type Step =
  | { name: 'pick' }
  | { name: 'map'; fileName: string; rows: string[][]; header: number; mapping: Mapping }
  | { name: 'check'; fileName: string; rows: string[][]; header: number; mapping: Mapping }
  | { name: 'saving'; done: number; total: number }
  | { name: 'done'; summary: ImportSummary; plan: ImportPlan; headers: string[] };

export function download(fileName: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const n = (v: number) => v.toLocaleString('en-IN');
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;

/** Import a product list from Excel or CSV: choose the file, match columns, check, import. */
export function ImportProducts({ onboarding = false }: { onboarding?: boolean }) {
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [policy, setPolicy] = useState<DuplicatePolicy>('skip');

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow={onboarding ? 'Set up products' : 'Products'} title="Import products" />
      <Steps current={step.name} />
      {step.name === 'pick' && <PickFile onRead={(fileName, rows) => {
        const header = detectHeaderRow(rows);
        setStep({ name: 'map', fileName, rows, header, mapping: suggestMapping(rows[header]) });
      }} />}
      {step.name === 'map' && (
        <MapColumns
          step={step}
          onChange={(s) => setStep(s)}
          onBack={() => setStep({ name: 'pick' })}
          onNext={() => setStep({ ...step, name: 'check' })}
        />
      )}
      {step.name === 'check' && (
        <Check
          step={step}
          policy={policy}
          setPolicy={setPolicy}
          onBack={() => setStep({ ...step, name: 'map' })}
          onImport={async (plan) => {
            setStep({ name: 'saving', done: 0, total: plan.counts.create + plan.counts.update });
            const out = await applyImport(getState().data, plan, step.fileName, Date.now(), (done, total) => setStep({ name: 'saving', done, total }));
            setImportedData(out.data);
            toast(`${plural(out.summary.job.created, 'product', 'products')} added${out.summary.job.updated ? `, ${n(out.summary.job.updated)} updated` : ''}.`, 'success');
            setStep({ name: 'done', summary: out.summary, plan, headers: step.rows[step.header] });
          }}
        />
      )}
      {step.name === 'saving' && (
        <div className="card mt-6 p-6" role="status" aria-live="polite" data-testid="import-progress">
          <p className="font-medium text-ink">Saving products…</p>
          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-sand">
            <div className="h-full rounded-full bg-emerald transition-[width]" style={{ width: `${step.total ? (step.done / step.total) * 100 : 100}%` }} />
          </div>
          <p className="mt-2 text-sm text-ink-3 num">
            {n(step.done)} of {n(step.total)}
          </p>
        </div>
      )}
      {step.name === 'done' && <Done step={step} onboarding={onboarding} onAgain={() => setStep({ name: 'pick' })} />}
    </div>
  );
}

function Steps({ current }: { current: Step['name'] }) {
  const names = ['Choose file', 'Match columns', 'Check', 'Done'];
  const at = { pick: 0, map: 1, check: 2, saving: 3, done: 3 }[current];
  return (
    <ol className="mb-5 flex gap-2 text-xs text-ink-3" aria-label="Import steps">
      {names.map((label, i) => (
        <li key={label} className={`flex-1 border-t-2 pt-2 ${i <= at ? 'border-emerald text-ink' : 'border-line'}`} aria-current={i === at ? 'step' : undefined}>
          {label}
        </li>
      ))}
    </ol>
  );
}

function PickFile({ onRead }: { onRead: (fileName: string, rows: string[][]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      onRead(file.name, await readRows(file));
    } catch (e) {
      setError(e instanceof ImportFileError ? e.message : 'This file could not be read. Save it as .xlsx or .csv and try again.');
    } finally {
      setReading(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="space-y-4">
      <label
        className="card flex cursor-pointer flex-col items-center border-dashed px-6 py-10 text-center transition-colors hover:border-line-strong"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void read(e.dataTransfer.files[0]);
        }}
      >
        <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-tint text-emerald" aria-hidden>
          <FileSpreadsheet size={26} />
        </span>
        <span className="font-medium text-ink">{reading ? 'Reading file…' : 'Choose an Excel or CSV file'}</span>
        <span className="mt-1 text-sm text-ink-3">.xlsx, .xls or .csv · up to 5 MB and {n(MAX_ROWS)} products</span>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="sr-only"
          data-testid="import-file"
          onChange={(e) => void read(e.target.files?.[0])}
          disabled={reading}
        />
      </label>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <span className="min-w-0">
          <span className="block font-medium text-ink">No list yet?</span>
          <span className="block text-sm text-ink-3">Fill in our template in Excel or Google Sheets, then import it here. Any column order works.</span>
        </span>
        <button type="button" className="btn btn-outline" onClick={() => download('billflow-products-template.csv', templateCsv())} data-testid="download-template">
          <Download size={18} aria-hidden /> Template
        </button>
      </div>
    </div>
  );
}

function MapColumns({
  step,
  onChange,
  onBack,
  onNext,
}: {
  step: Extract<Step, { name: 'map' }>;
  onChange: (s: Extract<Step, { name: 'map' }>) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const headers = step.rows[step.header];
  const width = Math.max(...step.rows.slice(step.header, step.header + 50).map((r) => r.length));
  const samples = (col: number) =>
    step.rows
      .slice(step.header + 1)
      .map((r) => cleanCell(r[col]))
      .filter(Boolean)
      .slice(0, 3);
  const errors = mappingErrors(step.mapping);
  const dataRows = step.rows.length - step.header - 1;

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <p className="text-ink">
          <span className="font-medium">{step.fileName}</span> · {n(dataRows)} {dataRows === 1 ? 'row' : 'rows'}
        </p>
        <label className="mt-3 block text-sm text-ink-2">
          Column headings are in row
          <select
            className="field mt-1.5 w-28"
            value={step.header}
            onChange={(e) => {
              const header = Number(e.target.value);
              onChange({ ...step, header, mapping: suggestMapping(step.rows[header]) });
            }}
          >
            {step.rows.slice(0, 10).map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="card divide-y divide-line px-5" data-testid="column-map">
        {Array.from({ length: width }, (_, col) => (
          <li key={col} className="grid gap-2 py-4 sm:grid-cols-[1fr_14rem] sm:items-center">
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink">{cleanCell(headers[col]) || `Column ${col + 1}`}</span>
              <span className="block truncate text-sm text-ink-3">{samples(col).join(' · ') || 'Empty'}</span>
            </span>
            <select
              className="field"
              aria-label={`Import “${cleanCell(headers[col]) || `Column ${col + 1}`}” as`}
              value={step.mapping[col] ?? ''}
              onChange={(e) => {
                const mapping = [...step.mapping];
                while (mapping.length < width) mapping.push(null);
                mapping[col] = (e.target.value || null) as ImportField | null;
                onChange({ ...step, mapping });
              }}
            >
              <option value="">Don’t import</option>
              {FIELDS.map((f) => (
                <option key={f} value={f}>
                  {FIELD_LABEL[f]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {errors.map((e) => (
        <p key={e} className="text-sm text-danger" role="alert">
          {e}
        </p>
      ))}
      <div className="flex gap-3">
        <button type="button" className="btn btn-outline flex-1" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary flex-1" disabled={errors.length > 0} onClick={onNext} data-testid="import-next">
          Check rows
        </button>
      </div>
    </div>
  );
}

const POLICY_TEXT: Record<DuplicatePolicy, [string, string]> = {
  skip: ['Keep mine', 'Leave products you already have as they are.'],
  update: ['Update them', 'Use the file’s price, stock and details for products you already have.'],
  variant: ['Add as separate products', 'For example a second brand of the same item.'],
};

function Check({
  step,
  policy,
  setPolicy,
  onBack,
  onImport,
}: {
  step: Extract<Step, { name: 'check' }>;
  policy: DuplicatePolicy;
  setPolicy: (p: DuplicatePolicy) => void;
  onBack: () => void;
  onImport: (plan: ImportPlan) => void;
}) {
  const data = getState().data;
  const plan = useMemo(() => planImport(data, step.rows, step.header, step.mapping, policy), [data, step, policy]);
  const c = plan.counts;
  const problems = plan.rows.filter((r) => r.action === 'error' || (r.action === 'skip' && !r.productId));
  const notes = plan.rows.filter((r) => (r.action === 'create' || r.action === 'update') && r.warnings.length);
  const ready = c.create + c.update;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="import-counts">
        <Count label="New products" value={c.create} tone="emerald" testId="count-create" />
        <Count label="Will update" value={c.update} testId="count-update" />
        <Count label="Skipped" value={c.skip} testId="count-skip" />
        <Count label="Have problems" value={c.error} tone={c.error ? 'danger' : undefined} testId="count-error" />
      </div>
      {c.empty > 0 && <p className="text-sm text-ink-3">{n(c.empty)} empty {c.empty === 1 ? 'row is' : 'rows are'} left out.</p>}
      {plan.columnWarnings.map((w) => (
        <p key={w} className="flex gap-2 text-sm text-amber" role="alert">
          <AlertTriangle size={18} className="shrink-0" aria-hidden /> {w}
        </p>
      ))}

      {plan.existing > 0 && (
        <fieldset className="card p-5">
          <legend className="sr-only">Products you already have</legend>
          <p className="font-medium text-ink">
            {n(plan.existing)} {plan.existing === 1 ? 'product is' : 'products are'} already in your list. What should happen to {plan.existing === 1 ? 'it' : 'them'}?
          </p>
          <div className="mt-3 space-y-2">
            {(Object.keys(POLICY_TEXT) as DuplicatePolicy[]).map((p) => (
              <label key={p} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line px-4 py-3 has-[:checked]:border-emerald has-[:checked]:bg-emerald-wash">
                <input type="radio" name="policy" className="mt-1 accent-emerald" checked={policy === p} onChange={() => setPolicy(p)} data-testid={`policy-${p}`} />
                <span>
                  <span className="block text-ink">{POLICY_TEXT[p][0]}</span>
                  <span className="block text-sm text-ink-3">{POLICY_TEXT[p][1]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {problems.length > 0 && (
        <details className="card p-5" open={problems.length <= 5}>
          <summary className="cursor-pointer font-medium text-ink">Rows that will not be imported ({n(problems.length)})</summary>
          <ul className="mt-3 space-y-2 text-sm" data-testid="import-problems">
            {problems.slice(0, 50).map((r) => (
              <li key={r.line} className="flex gap-3">
                <span className="w-16 shrink-0 text-ink-3 num">Row {r.line}</span>
                <span className="text-ink-2">{[...r.errors, ...r.warnings].join('; ')}</span>
              </li>
            ))}
          </ul>
          {problems.length > 50 && <p className="mt-2 text-sm text-ink-3">…and {n(problems.length - 50)} more. Download the full list after importing.</p>}
        </details>
      )}
      {notes.length > 0 && (
        <details className="card p-5">
          <summary className="cursor-pointer font-medium text-ink">Notes on rows that will be imported ({n(notes.length)})</summary>
          <ul className="mt-3 space-y-2 text-sm">
            {notes.slice(0, 50).map((r) => (
              <li key={r.line} className="flex gap-3">
                <span className="w-16 shrink-0 text-ink-3 num">Row {r.line}</span>
                <span className="text-ink-2">{r.warnings.join('; ')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex gap-3">
        <button type="button" className="btn btn-outline flex-1" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-primary flex-1" disabled={ready === 0} onClick={() => onImport(plan)} data-testid="import-confirm">
          <Upload size={18} aria-hidden /> {ready ? `Import ${n(ready)} ${ready === 1 ? 'product' : 'products'}` : 'Nothing to import'}
        </button>
      </div>
    </div>
  );
}

function Count({ label, value, tone, testId }: { label: string; value: number; tone?: 'emerald' | 'danger'; testId: string }) {
  const color = tone === 'emerald' ? 'text-emerald' : tone === 'danger' ? 'text-danger' : 'text-ink';
  return (
    <div className="card p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className={`mt-1 font-serif text-3xl num ${color}`} data-testid={testId}>
        {n(value)}
      </p>
    </div>
  );
}

function Done({ step, onboarding, onAgain }: { step: Extract<Step, { name: 'done' }>; onboarding: boolean; onAgain: () => void }) {
  const j = step.summary.job;
  const problems = j.failed + j.skipped;
  return (
    <div className="space-y-4" data-testid="import-done">
      <div className="card p-6">
        <CheckCircle2 size={30} className="text-emerald" aria-hidden />
        <p className="mt-3 font-serif text-3xl text-ink">Import finished</p>
        <ul className="mt-4 space-y-1.5 text-ink-2">
          <li className="num">{plural(j.created, 'new product', 'new products')} added</li>
          {j.updated > 0 && (
            <li className="num">{plural(j.updated, 'product', 'products')} updated</li>
          )}
          {j.skipped > 0 && (
            <li className="num">{plural(j.skipped, 'row', 'rows')} skipped</li>
          )}
          {j.failed > 0 && (
            <li className="num text-danger">
              {plural(j.failed, 'row had a problem', 'rows had problems')} and {j.failed === 1 ? 'was' : 'were'} not imported
            </li>
          )}
          {j.empty > 0 && (
            <li className="num">{plural(j.empty, 'empty row', 'empty rows')} left out</li>
          )}
        </ul>
        <p className="mt-3 text-sm text-ink-3">
          Opening stock and prices are recorded with this import, so they can be traced later. Everyday regional names are added where BillFlow knows them (chawal, biyyam, arisi for rice), so you can say them.
        </p>
      </div>
      {problems > 0 && (
        <button
          type="button"
          className="btn btn-outline w-full"
          onClick={() => download(`${j.fileName.replace(/\.[^.]+$/, '')}-not-imported.csv`, problemReportCsv(step.plan, step.headers))}
          data-testid="download-problems"
        >
          <Download size={18} aria-hidden /> Download rows not imported
        </button>
      )}
      <div className="flex gap-3">
        <button type="button" className="btn btn-outline flex-1" onClick={onAgain}>
          Import another file
        </button>
        <button type="button" className="btn btn-primary flex-1" onClick={() => navigate(onboarding ? '' : 'products')} data-testid="import-finish">
          {onboarding ? 'Start billing' : 'See products'}
        </button>
      </div>
    </div>
  );
}
