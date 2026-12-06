# 05 — Business Logic

This document is the specification the transaction engine must satisfy. It extends the rules already implemented in `src/domain/*` **[EXISTS]** and marks what is new **[PROPOSED]**.

## 1. Units and arithmetic

| Rule | Status |
|---|---|
| Money is integer **paise** (`int64` / Postgres `bigint`). No floats anywhere in persisted money. | [EXISTS] |
| Quantities are integer **milli-units** of the product's base unit (500 g of a kg product = 500). Postgres: `bigint qty_milli`. Supports 0.001 precision; enough for loose goods. | [EXISTS] |
| Line amount = `round_half_up(qty_milli × unit_price_paise / 1000)`. One function (`lineTotal`), used everywhere. | [EXISTS — remove inline duplicate in executor] |
| Spoken line total wins: `daal 2 kilo 180` → amount 18000, unit price derived = `round(18000×1000/2000)` = 9000. Amount stored as spoken; unit price stored as derived. | [EXISTS] |
| Percent discount = `round_half_up(subtotal × pct / 100)`. | [EXISTS] |
| Bill-level discount is allocated to lines pro rata (largest-remainder method so Σ = discount exactly) for COGS/profit and returns. | [PROPOSED] |
| Units: `kg, g, l, ml, piece, packet, dozen, box, bundle`; conversions only within a dimension (mass, volume, count with dozen=12). | [EXISTS + extend] |
| Business day: Asia/Kolkata, cutoff 00:00 (configurable later). | [EXISTS] |

## 2. Core invariants (must hold after every commit)

1. **Sale balance**: `sale.total = Σ sale_items.amount − sale.discount` and `sale.total = Σ tender allocations (cash/upi/card/…) + credit portion`.
2. **Customer balance** = `Σ credit_ledger_entries.amount` for that customer. Never stored as an editable field; a cached `customer_balances` row is rebuilt from entries and verified on sync.
3. **Stock** = `Σ inventory_movements.qty_milli` for a tracked product. Never edited directly.
4. **Immutability**: rows in `sales`, `sale_items`, `payments`, `credit_ledger_entries`, `inventory_movements`, `expenses`, `purchases` are never updated in financial fields and never deleted. Only `status` / `reversed_by_id` / `cancelled_at` change, always with an audit row.
5. **Every reversal points to what it reverses** (`reverses_id`) and a record can be reversed at most once (unique constraint).
6. **Idempotency**: every committing command has a client-generated `command_id` (UUIDv7). Re-executing the same `command_id` returns the original result and writes nothing.
7. **No revenue from repayments**: repayments touch `payments` + `credit_ledger_entries` only, never `sales`.
8. **Atomicity**: all records of one command commit in one DB transaction or not at all.

## 3. The transaction engine [PROPOSED]

Today `ledger.commitCashBill` / `commitCreditBill` already build a whole new `AppData` and persist it in one `setItem` — the right idea. The engine generalises it:

```ts
interface Command<TInput> {
  commandId: string;        // idempotency key (UUIDv7)
  shopId: string;
  actor: { userId: string; deviceId: string; role: Role };
  source: 'voice' | 'text' | 'manual' | 'sync';
  issuedAt: string;         // client clock, ISO
  type: CommandType;        // 'sale.confirm' | 'repayment.record' | ...
  input: TInput;            // validated by schema
}

interface CommandResult<T> {
  ok: true; commandId: string; data: T; events: DomainEvent[];
} | { ok: false; commandId: string; error: DomainError };
```

Pipeline (identical on device and server):

1. **Authorise** — actor role allowed for `type` (doc 11).
2. **Schema-validate** input (zod, shared).
3. **Idempotency check** — `command_log` has `commandId`? return stored result.
4. **Load** required aggregates (draft, customer, products, balances).
5. **Domain-validate** — pure functions in `domain/*` (existing `validateQty`, `validateRate`, `finalizeBill`, + new).
6. **Plan** — produce the full list of rows to insert/update (pure; easily unit-tested).
7. **Persist** — one DB transaction: rows + `audit_logs` + `command_log` + `sync_outbox`.
8. **Emit** domain events (`SaleCompleted`, `RepaymentRecorded`, …) to in-process subscribers (read-model caches, UI).

### Transaction execution sequence

```mermaid
sequenceDiagram
  participant Caller as Caller (UI button / Assistant tool / Sync)
  participant App as Application service
  participant Auth as Policy
  participant Dom as Domain (pure)
  participant Repo as Repository
  participant DB as DB (IndexedDB or Postgres)
  Caller->>App: execute(command)
  App->>Auth: can(actor, command.type, shopId)?
  Auth-->>App: allow / deny
  App->>Repo: findCommand(commandId)
  alt already executed
    Repo-->>App: stored result
    App-->>Caller: same result (no writes)
  else new
    App->>Repo: load aggregates
    App->>Dom: validate + plan(command, aggregates)
    alt invalid
      Dom-->>App: DomainError(code, details)
      App-->>Caller: {ok:false, error}
    else valid
      Dom-->>App: WritePlan(rows, events)
      App->>DB: BEGIN
      App->>DB: insert/update rows
      App->>DB: insert audit_logs, command_log, sync_outbox
      App->>DB: COMMIT
      App->>App: publish events → caches, UI
      App-->>Caller: {ok:true, data, events}
    end
  end
```

## 4. Financial concepts — definitions

| Concept | Source | Increases when | Never includes |
|---|---|---|---|
| **Sales revenue** | `sales` (completed) − `sale_returns` | Sale committed | Repayments, advances |
| **Cash collections** | `payments` direction=in, by mode | Any money received (sale tender or repayment) | Credit given |
| **Outstanding credit** | Σ positive customer balances | Credit sale, opening balance | Cash sales |
| **Repayments** | `payments` with `purpose = repayment` | Customer pays old dues | Revenue |
| **Advances** | Negative customer balance | Customer overpays / pays ahead | Revenue (becomes revenue when consumed by a sale) |
| **Expenses** | `expenses` | Recorded expense | Purchases of stock, owner drawings |
| **COGS** | `sale_items.unit_cost_paise × qty` (tracked items) | Sale of tracked item | Untracked items |
| **Gross profit** | Net sales (tracked) − COGS | | |
| **Net profit** | Gross profit − expenses − stock losses | | |

### Costing method
Moving weighted-average cost per product, updated on each `purchase` movement: `new_avg = (stock_qty × avg + in_qty × cost) / (stock_qty + in_qty)`, computed in paise per base unit, half-up. If stock is ≤ 0 at purchase time, `new_avg = cost`. `sale_items.unit_cost_paise` snapshots the average at sale time. Products with no cost history have `unit_cost_paise = null`; profit reports show coverage ("profit computed for 82% of sales").

## 5. Validation rules (centralised)

| Field | Rule | Error code |
|---|---|---|
| qty_milli | integer, 1 … 10,000,000 | `INVALID_QTY` |
| unit_price_paise | integer, 0 … 10,000,000 | `INVALID_RATE` |
| items per sale | 1 … 100 | `TOO_MANY_ITEMS`, `EMPTY_BILL` |
| discount | 0 … subtotal | `DISCOUNT_EXCEEDS_SUBTOTAL` |
| tenders | Σ = total; each > 0; credit requires customer | `TENDER_MISMATCH`, `CUSTOMER_REQUIRED` |
| repayment | amount > 0; > balance → requires `allowAdvance` | `OVERPAYMENT` |
| return qty | ≤ sold − returned | `RETURN_EXCEEDS_SOLD` |
| reversal | target exists, same shop, not already reversed | `ALREADY_REVERSED`, `NOT_FOUND` |
| customer name | 2–60 chars after trimming | `INVALID_NAME` |
| phone | Indian mobile `[6-9]\d{9}` (normalised) | `INVALID_PHONE` |
| expense | amount > 0, category valid | `INVALID_AMOUNT`, `INVALID_CATEGORY` |
| stock adjustment | reason required | `REASON_REQUIRED` |
| sanity | single sale total > ₹5,00,000 or line > ₹1,00,000 → requires explicit confirm | `NEEDS_CONFIRMATION` |

All codes are shared between client and server and map to localised messages in `languages/*`.

## 6. Confirmation policy

| Operation | Confirm? | Shows |
|---|---|---|
| Add/edit/remove draft line, discount | No (undo available) | New total |
| Cash/UPI/card sale | No (configurable threshold) | Total, mode |
| Credit or partial-credit sale | **Yes** | Customer, previous / this / new balance |
| Repayment | **Yes** | Customer, amount, mode, remaining balance; duplicate warning |
| Create customer during voice flow | **Yes** | Name (+ phone) and closest existing matches |
| Opening balance | **Yes** | Amount |
| Product price change | **Yes** | Old → new, effective time |
| Cancel/reverse sale, payment, expense, purchase | **Yes** | What is reversed and effect on balances/stock |
| Return/refund | **Yes** | Items, refund amount, mode |
| Expense | No if ≤ threshold (₹2,000 default) else yes | Category, amount |
| Uncertain lines (low STT confidence / fuzzy match) | **Yes before tender** | Highlighted lines |

Confirmations are bound to a **snapshot hash** of what was shown. If the draft, customer balance or amounts change before "haan", the confirmation is void and re-asked.

## 7. Duplicate prevention

| Risk | Guard |
|---|---|
| Double-tap Save / repeated "haan" | `command_id` idempotency + draft id = sale id (unique) |
| Same repayment entered twice | Same customer + amount within 2 min → warning in confirmation (existing) |
| Sync retry | Server upsert by `command_id`; outbox entries replayed safely |
| Two devices create the same customer offline | Merge suggestion after sync (phonetic name + phone), never auto-merge |
| STT repeats an utterance | Voice turn id; identical final transcript within 1.5 s is dropped |

## 8. Corrections and reversals

Never delete. Every correction is a new record:

| Target | Reversal records |
|---|---|
| Sale (cancel) | `sales.status=cancelled, cancelled_by_command`; `credit_ledger_entries` reversal for credit part; refund `payments` (out) if money returned or `payment_allocations` voided if not yet handed; `inventory_movements` `sale_reversal` |
| Payment / repayment | `payments.status=reversed`; ledger reversal entry (+amount) |
| Expense | `expenses.status=reversed`; contra payment if cash returned |
| Purchase | `purchases.status=reversed`; `inventory_movements` `purchase_reversal`; average cost recomputed from movements |
| Stock adjustment | Opposite adjustment with `reverses_id` |
| Price change | New price row (history retained) |
| Customer edit | New values, old values in audit diff |

## 9. Rate memory (replacing silent `rememberRates`)

- Each product has a **list price** (current `product_prices` row).
- A sale line stores `unit_price_paise` (what was charged) and `list_price_paise` (what the list said).
- If they differ for a non-uncertain line, after commit the assistant asks once per product per day: "Tamatar ab ₹40 kilo hi rakhun?" Yes → price change command (confirmed). No → nothing.
- Items flagged uncertain never update prices (existing rule kept).
