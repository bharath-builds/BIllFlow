# 07 — Database Design

PostgreSQL schema (server, source of truth after sync). The client IndexedDB mirrors the same tables for one shop, with the same ids and column names (camelCase in TS, snake_case in SQL).

## 1. Conventions

- **Primary keys**: `uuid` (UUIDv7, generated on the client so records exist offline and ids are time-sortable).
- **Tenant key**: every business table has `shop_id uuid not null references shops(id)`; every unique index and every foreign key that crosses business tables includes `shop_id` (composite FKs `(shop_id, x_id)`) so a row can never reference another shop's row.
- **Money**: `bigint` paise, column suffix `_paise`. **Quantity**: `bigint` milli-units, suffix `_milli`.
- **Time**: `timestamptz` UTC; `business_date date` stored on transactional rows (computed in shop timezone at commit) for cheap daily reporting.
- **Provenance** on transactional rows: `created_by uuid` (user), `device_id uuid`, `command_id uuid`, `source text` (`voice|text|manual|import|sync`).
- **Mutable reference rows** (products, customers, preferences) carry `row_version int` for optimistic concurrency and `updated_at`.
- **Immutable financial rows**: no `updated_at` on amounts; status transitions only, enforced by trigger `forbid_financial_update` that rejects updates to amount/qty columns.
- **No hard deletes** of business data. Reference data uses `archived_at`.

## 2. Entity relationships

```mermaid
erDiagram
  USERS ||--o{ SHOP_MEMBERSHIPS : has
  SHOPS ||--o{ SHOP_MEMBERSHIPS : has
  SHOPS ||--|| SHOP_PREFERENCES : configures
  SHOPS ||--o{ DEVICES : registers
  SHOPS ||--o{ PRODUCTS : sells
  PRODUCTS ||--o{ PRODUCT_ALIASES : "known as"
  PRODUCTS ||--o{ PRODUCT_PRICES : "priced by"
  SHOPS ||--o{ CUSTOMERS : serves
  SHOPS ||--o{ SALES : records
  SALES ||--|{ SALE_ITEMS : contains
  PRODUCTS ||--o{ SALE_ITEMS : "sold as"
  CUSTOMERS ||--o{ SALES : "buys (optional)"
  SALES ||--o{ SALE_RETURNS : "returned via"
  SALE_RETURNS ||--|{ SALE_RETURN_ITEMS : contains
  SALE_ITEMS ||--o{ SALE_RETURN_ITEMS : "returned from"
  SHOPS ||--o{ PAYMENTS : "money in/out"
  PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : "applied to"
  SALES ||--o{ PAYMENT_ALLOCATIONS : "paid by"
  CUSTOMERS ||--o{ CREDIT_LEDGER_ENTRIES : owes
  SALES ||--o{ CREDIT_LEDGER_ENTRIES : "credit from"
  PAYMENTS ||--o{ CREDIT_LEDGER_ENTRIES : "settles"
  PRODUCTS ||--o{ INVENTORY_MOVEMENTS : moves
  SHOPS ||--o{ SUPPLIERS : "buys from"
  SUPPLIERS ||--o{ PURCHASES : supplies
  PURCHASES ||--|{ PURCHASE_ITEMS : contains
  PRODUCTS ||--o{ PURCHASE_ITEMS : "bought as"
  SHOPS ||--o{ EXPENSES : spends
  SHOPS ||--o{ ASSISTANT_SESSIONS : converses
  ASSISTANT_SESSIONS ||--o{ ASSISTANT_TURNS : has
  ASSISTANT_SESSIONS ||--o{ PENDING_ACTIONS : awaits
  SHOPS ||--o{ AUDIT_LOGS : audits
  SHOPS ||--o{ COMMAND_LOG : executed
  DEVICES ||--o{ SYNC_RECORDS : syncs
```

## 3. Tables

### Identity and tenancy
```sql
users            (id uuid pk, phone_e164 text unique not null, display_name text,
                  preferred_lang text not null default 'hi', created_at, last_login_at)
shops            (id uuid pk, name text not null, address text, phone text, upi_vpa text,
                  timezone text not null default 'Asia/Kolkata', currency char(3) default 'INR',
                  is_demo bool not null default false, created_at, archived_at)
shop_memberships (shop_id fk, user_id fk, role text check (role in ('owner','manager','cashier')),
                  status text default 'active', invited_by uuid, created_at,
                  primary key (shop_id, user_id))
shop_preferences (shop_id pk fk, ui_lang, reply_lang, speak bool, voice_uri, speech_rate numeric(3,2),
                  stt_provider, tts_provider, nlu_provider, confirm_cash_above_paise bigint,
                  confirm_expense_above_paise bigint default 200000, receipt_footer text,
                  features jsonb default '{}', row_version, updated_at)
devices          (id uuid pk, shop_id fk, user_id fk, label text, sale_series char(2) not null,
                  last_seen_at, revoked_at, unique (shop_id, sale_series))
```

### Catalogue
```sql
products         (id uuid pk, shop_id, name text not null, names jsonb default '{}',  -- per-language display
                  unit text not null check (unit in ('kg','g','l','ml','piece','packet','dozen','box','bundle')),
                  category text, track_stock bool default false, low_stock_milli bigint,
                  avg_cost_paise bigint,              -- cache, rebuilt from movements
                  row_version, created_at, updated_at, archived_at,
                  unique (shop_id, lower(name)) where archived_at is null)
product_aliases  (id uuid pk, shop_id, product_id fk, alias text not null, phonetic_key text not null,
                  lang text, source text check (source in ('seed','user','learned')),
                  unique (shop_id, product_id, alias))
                  index (shop_id, phonetic_key)
product_prices   (id uuid pk, shop_id, product_id fk, unit_price_paise bigint not null check (>= 0),
                  effective_from timestamptz not null, effective_to timestamptz,
                  command_id, created_by, created_at,
                  exclude using gist (product_id with =, tstzrange(effective_from, effective_to) with &&))
```

### Customers and credit
```sql
customers        (id uuid pk, shop_id, name text not null, phone text, phonetic_key text not null,
                  credit_limit_paise bigint, notes text, row_version, created_at, updated_at, archived_at)
                  index (shop_id, phonetic_key); index (shop_id, phone)
credit_ledger_entries
                 (id uuid pk, shop_id, customer_id fk, business_date date not null,
                  kind text check (kind in ('opening','sale_credit','repayment','advance',
                                            'return_credit','reversal','adjustment')),
                  amount_paise bigint not null check (amount_paise <> 0),  -- +owes more, −owes less
                  sale_id uuid null, payment_id uuid null, sale_return_id uuid null,
                  reverses_id uuid null unique references credit_ledger_entries(id),
                  note text, command_id, created_by, device_id, created_at)
                  index (shop_id, customer_id, created_at)
customer_balances (shop_id, customer_id pk, balance_paise bigint, last_entry_at, entry_count)
                  -- derived cache; rebuilt from ledger; verified on sync
```

### Sales
```sql
sales            (id uuid pk,                         -- = draft id (idempotency)
                  shop_id, number text not null,      -- e.g. 'A-000123' (device series + seq)
                  business_date date not null, customer_id uuid null,
                  subtotal_paise bigint not null, discount_paise bigint not null default 0,
                  total_paise bigint not null check (total_paise > 0),
                  credit_paise bigint not null default 0,  -- portion put on khata
                  status text check (status in ('completed','cancelled')) default 'completed',
                  replaces_sale_id uuid null, cancelled_at, cancelled_by_command uuid,
                  command_id uuid not null, created_by, device_id, source, created_at,
                  unique (shop_id, number), unique (shop_id, command_id),
                  check (total_paise = subtotal_paise - discount_paise),
                  check (credit_paise = 0 or customer_id is not null))
                  index (shop_id, business_date); index (shop_id, customer_id, created_at)
sale_items       (id uuid pk, shop_id, sale_id fk, line_no int, product_id uuid null,
                  name_snapshot text not null, unit text not null,
                  qty_milli bigint check (qty_milli > 0),
                  unit_price_paise bigint check (>= 0), list_price_paise bigint null,
                  amount_paise bigint not null, discount_alloc_paise bigint default 0,
                  unit_cost_paise bigint null,   -- avg cost snapshot (tracked items)
                  was_uncertain bool default false,
                  unique (sale_id, line_no))
sale_returns     (id uuid pk, shop_id, sale_id fk, business_date, amount_paise bigint > 0,
                  refund_mode text check (in ('cash','upi','card','credit_note')),
                  reason text, command_id, created_by, created_at)
sale_return_items(id uuid pk, sale_return_id fk, sale_item_id fk, qty_milli > 0, amount_paise,
                  restock bool default true)
```
Invariant enforced by deferred constraint trigger at commit: `sales.total_paise = Σ sale_items.amount_paise − discount_paise` and `total_paise = Σ payment_allocations.amount_paise + credit_paise`.

### Money movement
```sql
payments         (id uuid pk, shop_id, business_date, direction text check (in ('in','out')),
                  purpose text check (purpose in ('sale','repayment','advance','refund',
                                                  'purchase','expense','other')),
                  mode text check (mode in ('cash','upi','card','bank','other')),
                  amount_paise bigint check (> 0), reference text, customer_id uuid null,
                  supplier_id uuid null, status text default 'posted' check (in ('posted','reversed')),
                  reverses_id uuid null unique, command_id not null, created_by, device_id, created_at,
                  unique (shop_id, command_id, id))
                  index (shop_id, business_date, mode)
payment_allocations (id uuid pk, shop_id, payment_id fk, sale_id fk null, purchase_id fk null,
                  expense_id fk null, amount_paise bigint > 0,
                  check (num_nonnulls(sale_id, purchase_id, expense_id) = 1))
```

### Inventory, purchases, expenses
```sql
inventory_movements (id uuid pk, shop_id, product_id fk, business_date,
                  type text check (type in ('opening','purchase','sale','sale_reversal','return',
                                            'adjustment','purchase_reversal')),
                  qty_milli bigint not null check (qty_milli <> 0),   -- signed
                  unit_cost_paise bigint null, reason text null,
                  sale_item_id uuid null, purchase_item_id uuid null, sale_return_item_id uuid null,
                  reverses_id uuid null unique, command_id, created_by, device_id, created_at)
                  index (shop_id, product_id, created_at)
product_stock    (shop_id, product_id pk, qty_milli bigint, updated_at)  -- derived cache
suppliers        (id uuid pk, shop_id, name, phone, row_version, created_at, archived_at)
purchases        (id uuid pk, shop_id, supplier_id null, business_date, bill_ref text,
                  total_paise bigint > 0, paid_paise bigint >= 0, status ('posted','reversed'),
                  reverses_id null unique, command_id, created_by, device_id, created_at,
                  check (paid_paise <= total_paise))
purchase_items   (id uuid pk, purchase_id fk, product_id fk, qty_milli > 0, unit_cost_paise >= 0,
                  amount_paise)
expenses         (id uuid pk, shop_id, business_date, category text, amount_paise > 0,
                  mode text, note text, status ('posted','reversed'), reverses_id null unique,
                  command_id, created_by, device_id, created_at)
                  index (shop_id, business_date, category)
```

### Assistant
```sql
assistant_sessions (id uuid pk, shop_id, user_id, device_id, started_at, ended_at, lang)
assistant_turns  (id uuid pk, session_id fk, seq int, input_mode ('voice','text','manual'),
                  transcript text, stt_confidence numeric, nlu_provider text, intent text,
                  tool_calls jsonb, outcome text, latency_ms int, created_at)
                  -- transcript retention: 30 days, then nulled (privacy)
pending_actions  (id uuid pk, shop_id, session_id fk, kind text, payload jsonb,
                  snapshot_hash text not null, expires_at timestamptz not null,
                  status ('open','confirmed','cancelled','expired'), resolved_command_id uuid,
                  created_at)
```

### Audit and sync
```sql
audit_logs       (id uuid pk, shop_id, at timestamptz, actor_user_id, device_id, source,
                  action text, entity text, entity_id uuid, command_id uuid,
                  before jsonb, after jsonb, ip inet null)
                  -- append-only; insert-only grant; partitioned monthly
command_log      (shop_id, command_id pk, type, actor_user_id, device_id, received_at,
                  status ('applied','rejected'), result jsonb, error_code text)
sync_records     (id bigserial pk,          -- server change sequence = pull cursor
                  shop_id, entity text, entity_id uuid, op ('insert','update'),
                  row_version int, command_id uuid, device_id uuid, at timestamptz)
                  index (shop_id, id)
device_cursors   (device_id pk, shop_id, last_pulled_seq bigint, last_push_at)
```

Client-only stores: `sale_drafts` (open/parked drafts with undo stack), `sync_outbox` (pending commands), `meta` (cursor, schema version, device series counter).

## 4. Isolation

- **Row-Level Security** on every business table: `using (shop_id = current_setting('app.shop_id')::uuid)`; the API sets `app.shop_id` per request after verifying membership. Defence-in-depth on top of repository-level scoping.
- Composite FKs `(shop_id, id)` prevent cross-shop references even with a bug in the API.
- The API DB role has no `DELETE` on financial tables and only `INSERT` on `audit_logs`.

## 5. Bill numbering

Offline devices can't share one counter. Each device gets a 2-letter **sale series** on registration (`A`, `B`, …). Numbers are `series-seq` (e.g., `A-000123`), seq per device, gapless per device; unique `(shop_id, number)`. Owner sees "Bill A-123". Local-only mode uses series `A`. (GST invoicing, if added, needs per-financial-year series — see unresolved.)

## 6. Corrections without deleting history

Documented per entity in doc 05 §8. Summary: a correction is always a new row with `reverses_id` (unique ⇒ at most one reversal) plus a status flip on the original, inside the same transaction, with an audit row containing before/after.

## 7. Derived caches

`customer_balances`, `product_stock`, `products.avg_cost_paise`, `daily_summaries` are caches. Each has a `rebuild(shop_id)` job; the nightly job (server) and on-demand check (client, after sync) recompute and compare; mismatch → recompute wins, `audit_logs` action `cache_repair` + error metric.

## 8. Migration from the prototype

| Prototype | Target |
|---|---|
| `settings` | `shops` + `shop_preferences` |
| `products` (rate on product) | `products` + `product_aliases` + one `product_prices` row |
| `customers` | `customers` (+ phonetic key) |
| `bills[]` with items | `sales` + `sale_items`; method `cash` → `payments` cash + allocation; method `credit` → `credit_paise = total` |
| `ledger[]` opening/credit/payment/reversal | `credit_ledger_entries` kinds opening/sale_credit/repayment/reversal |
| `payments[]` | `payments` purpose `repayment` |
| `voidedAt` | `status = cancelled/reversed` + reversal rows already present in ledger |
| `billCounter`, `number` | `number = 'A-' + pad(number)` |
| `draft` | `sale_drafts` |

Migration is a pure function `legacyToV2(AppData) → Rows[]` with a round-trip test: every balance and daily summary computed from v1 equals the same figure from v2.

## 9. Unresolved

- GST: add `tax_rate_bp`, `taxable_paise`, `tax_paise`, `hsn` to `sale_items` when invoicing is in scope; numbering per financial year.
- Supplier payables ledger (mirror of customer ledger) — P2.
- Multi-shop owners — schema supports; UI not planned.
- Data retention policy for voice transcripts (proposed 30 days) needs legal review under DPDP Act 2023.
