import { useMemo, useState, type FormEvent } from 'react';
import { Brain, Pencil, Plus, Trash2 } from 'lucide-react';
import { activeProducts, productName, UNITS } from '../domain/catalog';
import { activeLearned, targetLabel } from '../domain/learning';
import { editLearnedItem, forgetLearnedItem, teach, useStore } from '../state/store';
import type { LearnedItem, LearnedKind, Unit } from '../types';
import { UNIT_LABEL } from '../utils/money';
import { Sheet } from './ui';

const GROUPS: { kind: LearnedKind; title: string; empty: string }[] = [
  { kind: 'product_name', title: 'Names for products', empty: 'No product names learned yet.' },
  { kind: 'customer_nickname', title: 'Customer nicknames', empty: 'No nicknames learned yet.' },
  { kind: 'preferred_unit', title: 'Units when none is said', empty: 'No units learned yet.' },
];

type Editing = { mode: 'add' } | { mode: 'edit'; item: LearnedItem } | null;

/**
 * Settings → "What your assistant knows": everything learned for this shop,
 * with edit and forget. Forgetting keeps the record but stops it matching.
 */
export function AssistantKnowledge() {
  const data = useStore((s) => s.data);
  const items = activeLearned(data.learned);
  const [editing, setEditing] = useState<Editing>(null);
  const [forgetting, setForgetting] = useState<LearnedItem | null>(null);
  const lang = data.settings.lang;

  const label = (l: LearnedItem) => {
    if (l.kind === 'customer_nickname') return targetLabel(data, l);
    const p = data.products.find((x) => x.id === l.targetId);
    return p ? productName(p, lang) : '—';
  };

  return (
    <section className="card mt-5 p-5 md:p-6" aria-labelledby="knows-title" data-testid="assistant-knows">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="knows-title" className="text-[1.5rem] text-ink">
            What your assistant knows
          </h2>
          <p className="mt-1 text-sm text-ink-3">
            Learned only when you say so — answer a question with “haan, yaad rakho” (or “always”) — or added here. Only for this shop.
          </p>
        </div>
        <button type="button" className="btn btn-outline shrink-0" onClick={() => setEditing({ mode: 'add' })} data-testid="teach-add">
          <Plus size={16} aria-hidden /> Add
        </button>
      </div>

      {GROUPS.map((g) => {
        const list = items.filter((l) => l.kind === g.kind);
        return (
          <div key={g.kind} className="mt-5">
            <h3 className="eyebrow">{g.title}</h3>
            {list.length === 0 ? (
              <p className="mt-2 text-sm text-ink-3">{g.empty}</p>
            ) : (
              <ul className="mt-1 divide-y divide-line">
                {list.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 py-3" data-testid="learned-row">
                    <Brain size={18} className="shrink-0 text-emerald" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">
                        {l.kind === 'preferred_unit' ? `${label(l)} → ${UNIT_LABEL[l.unit as Unit]}` : `“${l.phrase}” → ${label(l)}`}
                      </span>
                      <span className="block text-xs text-ink-3">
                        {l.source === 'confirmation' ? 'You confirmed it while billing' : 'Added by you'} · {new Date(l.updatedAt).toLocaleDateString('en-IN')}
                      </span>
                    </span>
                    <button type="button" className="icon-btn" aria-label={`Edit ${l.phrase}`} onClick={() => setEditing({ mode: 'edit', item: l })}>
                      <Pencil size={16} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn text-danger" aria-label={`Forget ${l.phrase}`} onClick={() => setForgetting(l)} data-testid="forget-learned">
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      {editing && <TeachSheet key={editing.mode === 'edit' ? editing.item.id : 'add'} editing={editing} onClose={() => setEditing(null)} />}

      <Sheet
        open={Boolean(forgetting)}
        onClose={() => setForgetting(null)}
        eyebrow="What your assistant knows"
        title={forgetting ? `Forget “${forgetting.kind === 'preferred_unit' ? label(forgetting) : forgetting.phrase}”?` : ''}
        footer={
          <div className="flex gap-3">
            <button type="button" className="btn btn-outline flex-1" onClick={() => setForgetting(null)}>
              Keep
            </button>
            <button
              type="button"
              className="btn btn-danger flex-1"
              data-testid="confirm-forget"
              onClick={() => {
                if (forgetting) forgetLearnedItem(forgetting.id);
                setForgetting(null);
              }}
            >
              Forget
            </button>
          </div>
        }
      >
        <p className="text-ink-2">The assistant will stop using it straight away. A record that it was forgotten is kept.</p>
      </Sheet>
    </section>
  );
}

function TeachSheet({ editing, onClose }: { editing: Exclude<Editing, null>; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const current = editing.mode === 'edit' ? editing.item : null;
  const products = useMemo(() => activeProducts(data.products), [data.products]);
  const [kind, setKind] = useState<LearnedKind>(current?.kind ?? 'product_name');
  const [targetId, setTargetId] = useState(current?.targetId ?? '');
  const [phrase, setPhrase] = useState(current?.kind === 'preferred_unit' ? '' : (current?.phrase ?? ''));
  const [unit, setUnit] = useState<Unit>(current?.unit ?? 'packet');
  const [error, setError] = useState<string | null>(null);
  const targets = kind === 'customer_nickname' ? data.customers.map((c) => ({ id: c.id, name: c.name })) : products.map((p) => ({ id: p.id, name: productName(p, data.settings.lang) }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let err: string | null;
    if (current) err = editLearnedItem(current.id, kind === 'preferred_unit' ? { unit } : { phrase });
    else {
      if (!targetId) return setError(kind === 'customer_nickname' ? 'Choose a customer.' : 'Choose a product.');
      const product = products.find((p) => p.id === targetId);
      err =
        kind === 'preferred_unit'
          ? teach({ kind, targetId, unit, phrase: product?.name ?? '' })
          : teach({ kind, targetId, phrase });
    }
    if (err) setError(err);
    else onClose();
  };

  return (
    <Sheet open onClose={onClose} eyebrow="What your assistant knows" title={current ? 'Edit' : 'Teach the assistant'} testId="teach-sheet">
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        {!current && (
          <>
            <label className="block text-sm font-medium text-ink-2">
              What is it?
              <select
                className="field mt-1.5"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as LearnedKind);
                  setTargetId('');
                }}
                data-testid="teach-kind"
              >
                <option value="product_name">Another name for a product</option>
                <option value="customer_nickname">A customer’s nickname</option>
                <option value="preferred_unit">The unit a product is sold in when no unit is said</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-ink-2">
              {kind === 'customer_nickname' ? 'Customer' : 'Product'}
              <select className="field mt-1.5" value={targetId} onChange={(e) => setTargetId(e.target.value)} data-testid="teach-target">
                <option value="">Choose…</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {kind === 'preferred_unit' ? (
          <label className="block text-sm font-medium text-ink-2">
            Unit
            <select className="field mt-1.5" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {UNIT_LABEL[u]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-sm font-medium text-ink-2">
            {kind === 'customer_nickname' ? 'Nickname' : 'Name you say'}
            <input className="field mt-1.5" value={phrase} onChange={(e) => setPhrase(e.target.value)} maxLength={40} placeholder={kind === 'customer_nickname' ? 'e.g. Pappu' : 'e.g. small rice'} data-testid="teach-phrase" />
          </label>
        )}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" type="submit" data-testid="teach-save">
          Save
        </button>
      </form>
    </Sheet>
  );
}
