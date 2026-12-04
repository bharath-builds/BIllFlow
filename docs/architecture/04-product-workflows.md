# 04 — Product Workflows

Part A defines each module. Part B defines each business workflow as **Before → During → After**, with the records written atomically at commit. Record names refer to tables in doc 07; tool names refer to doc 09.

---

## Part A — Modules

### A1. Home and daily overview
| | |
|---|---|
| Purpose | Tell the owner, in one glance, how today is going and what needs attention. |
| Entry points | App open, nav, "Home"/"ghar" voice, after completing a transaction (optional) |
| User actions | Start bill, resume draft, resolve pending confirmations, open day summary, open low-stock, open setup checklist |
| Dependencies | Reports service (read), assistant session (pending), drafts |
| Validation | None (read-only) |
| Data | `daily_summary` read model for business day; pending actions; draft count; sync status |
| Success | Figures match Reports exactly (same query) |
| Failure | DB read error → banner + retry; never shows stale numbers without a "last updated" stamp |

### A2. Sales and billing
| | |
|---|---|
| Purpose | Build a bill quickly and commit it with correct payment allocation. |
| Entry points | Billing tab, mic on any screen with an item utterance, "naya bill", Home quick action |
| User actions | Add/update/remove item, discount, choose customer, take payment(s), save, print/share receipt, park draft, cancel draft |
| Dependencies | Products (lookup, price), Customers (credit), Payments, Inventory (tracked items), Receipts, Audit |
| Validation | qty > 0 and ≤ limit; rate ≥ 0; discount ≤ subtotal; total > 0; Σpayments + credit = total; credit requires a customer; uncertain lines confirmed |
| Data | `sale_drafts` (local), `sales`, `sale_items`, `payments`, `payment_allocations`, `credit_ledger_entries`, `inventory_movements` |
| Success | One `sale` with sequential number, receipt, updated balances and stock |
| Failure | Validation error → line highlighted with reason; commit failure → nothing written (atomic), draft retained |

Multiple parked drafts are supported (P1): "is bill ko rok do" parks; Home shows parked drafts.

### A3. Customers and credit
| | |
|---|---|
| Purpose | Digital khata: who owes what, why, and since when. |
| Entry points | Customers tab, customer name in any utterance, credit sale, repayment |
| User actions | Create/edit/archive customer, set opening balance, view ledger, record repayment, record advance, send reminder, share statement |
| Dependencies | Credit ledger, Payments, Sales (links), Reminders |
| Validation | Name 2–60 chars; phone valid E.164/Indian mobile; duplicate name+phone warning (not block); credit limit (optional) warning; repayment > 0 |
| Data | `customers`, `credit_ledger_entries`, `payments`, `customer_balances` (derived cache) |
| Success | Balance = Σ ledger entries, shown with last 3 entries |
| Failure | Ambiguous name → choose list; archived customer used → offer restore |

### A4. Inventory and products
| | |
|---|---|
| Purpose | Know prices always; know stock for the items the shop chooses to track. |
| Entry points | Products tab, unknown item in a bill, purchase entry, "X ka rate Y kar do" |
| User actions | Create/edit product, aliases, unit, price change (with history), enable stock tracking, adjust stock, view movements, low-stock threshold |
| Dependencies | Product prices, aliases (for matcher), inventory movements, purchases |
| Validation | Name unique per shop (case/script-insensitive via phonetic key warn); unit in allowed set; price ≥ 0; adjustments require reason |
| Data | `products`, `product_aliases`, `product_prices`, `inventory_movements`, `product_stock` (derived cache) |
| Success | Stock = Σ movements; price change effective from timestamp, old bills keep old prices |
| Failure | Negative stock allowed but flagged (counters can't stop selling because a count is wrong) |

Stock tracking is **opt-in per product** (`track_stock`). Untracked products never produce movements, never show stock, and are excluded from COGS-based profit (reported as "profit not computed for N items").

### A5. Purchases and expenses
| | |
|---|---|
| Purpose | Record money going out and stock coming in, so profit and cash are real. |
| Entry points | Purchases/Expenses tab, "50 kilo chawal aaya 2500 ka", "bijli bill 800", "chai 40" |
| User actions | Record purchase (supplier optional, items, cost, paid amount/mode), record expense (category, amount, mode, note), reverse either |
| Dependencies | Products, inventory movements, cost layers, payments (outflow) |
| Validation | amount > 0; purchase items qty > 0, cost ≥ 0; category from list or "other" |
| Data | `suppliers` (P1 minimal), `purchases`, `purchase_items`, `expenses`, `inventory_movements`, `payments` (direction = out) |
| Success | Stock in, average cost updated, cash-out reflected in day summary |
| Failure | Unknown product in purchase → create product flow |

### A6. Reports and business intelligence
| | |
|---|---|
| Purpose | Answer "how am I doing" with numbers the owner can trust. |
| Entry points | Reports tab, "aaj ka hisaab", "is hafte kitna bika", Home tiles |
| User actions | Pick day/range, view sales vs collections vs credit, top products, profit, outstanding ageing, expense breakdown, export CSV/PDF |
| Dependencies | All transactional tables (read-only) |
| Validation | Range ≤ 366 days on device (server for larger) |
| Data | Computed from source records; materialised `daily_summaries` cache rebuilt from records |
| Success | Every figure is drill-downable to records |
| Failure | If cache disagrees with recomputation → recompute wins, discrepancy logged |

### A7. Settings, language and voice
| | |
|---|---|
| Purpose | Shop profile, how the app talks, who can use it, where data goes. |
| User actions | Shop name/address/phone/UPI ID (for receipts), language, reply language, voice, speech rate, auto-speak, STT/TTS/NLU provider choice, staff (P1), backup/export/import, switch to demo shop, sign out |
| Validation | Provider keys verified with a test call before saving; staff roles limited to owner |
| Failure | Provider test fails → keep previous provider; deterministic fallback always available |

---

## Part B — Business workflows

Every committing workflow runs as **one engine command** (doc 05 §3): validate → build all records → write in one local DB transaction → append to sync outbox → emit domain event → UI update. Every commit writes an `audit_logs` row and uses a client-generated `command_id` (idempotency key).

### Billing lifecycle

```mermaid
stateDiagram-v2
  [*] --> Empty: new draft (id = future sale id)
  Empty --> Building: addBillItem
  Building --> Building: add / update / remove item, discount
  Building --> NeedsInput: unknown rate / ambiguous product / uncertain line
  NeedsInput --> Building: answered
  Building --> Tendering: "cash" / "UPI" / "khate mein" / Pay button
  Tendering --> AwaitingConfirm: credit or split or partial involved
  Tendering --> Committing: pure cash/UPI/card (no confirm)
  AwaitingConfirm --> Committing: "haan" / Confirm
  AwaitingConfirm --> Building: "nahi" / edit
  Committing --> Completed: atomic write OK
  Committing --> Building: validation failed (draft kept)
  Completed --> ReceiptShown
  ReceiptShown --> [*]
  Building --> Parked: "rok do"
  Parked --> Building: resume
  Building --> Discarded: "naya bill" / clear (draft only, no books touched)
  Completed --> Reversed: cancel sale (confirm) → reversal records
```

### B1. Cash sale
- **Before**: draft has ≥1 line, all lines certain, total > 0.
- **During**: user says "cash" or taps Cash. Optional "kitne diye?" tendered amount → change due shown (not stored as revenue).
- **After (atomic)**: `sales` (status `completed`, number from device series), `sale_items` (price snapshot, cost snapshot if tracked), `payments` (direction `in`, mode `cash`, amount = total), `payment_allocations` (payment → sale), `inventory_movements` (type `sale`, −qty) for tracked items, `audit_logs`. Receipt generated. Draft cleared. Product last-sold price updated **only** as a suggestion (see B10).

### B2. UPI / card / other modes
Same as B1 with `mode ∈ {upi, card, bank, other}` and optional `reference` (UTR / last 4). No gateway call. P2: show shop UPI QR with exact amount on screen for the customer to scan; user still confirms receipt of money ("aa gaya").

### B3. Credit sale (udhaar)

```mermaid
sequenceDiagram
  actor U as Shopkeeper
  participant A as Assistant
  participant T as Tools (confirmSale)
  participant E as Transaction engine
  participant DB as Local DB
  U->>A: "Ramesh ke khate mein daal do"
  A->>T: findCustomer("Ramesh")
  T-->>A: 1 match (cust_1), balance ₹250
  A->>A: build pending action confirm_credit_sale<br/>{draftId, customerId, total ₹670, prev ₹250, new ₹920}
  A-->>U: "Ramesh: pehle ₹250, yeh bill ₹670, naya ₹920. Save karun?"
  U->>A: "haan"
  A->>T: confirmSale(draftId, tenders=[credit ₹670], customerId, commandId)
  T->>E: validate draft unchanged since confirmation (hash), customer active
  E->>DB: BEGIN
  E->>DB: sales, sale_items
  E->>DB: credit_ledger_entries (+67000, ref sale)
  E->>DB: inventory_movements (tracked items)
  E->>DB: audit_logs, sync_outbox
  E->>DB: COMMIT
  E-->>T: {saleId, number, newBalance ₹920}
  T-->>A: structured result
  A-->>U: "Ramesh ke khate mein ₹670 jud gaye. Naya baaki ₹920." + receipt
```

Rules: customer must be named or selected explicitly (never inferred from the previous turn for credit); confirmation shows previous/this/new balance; if the draft changes between confirmation and commit, the confirmation is invalidated (draft hash mismatch); optional credit limit gives a warning, owner may override.

### B4. Partial payment at sale
"670 ka bill, 400 cash diye, baaki khate mein" → tenders `[cash 400, credit 270]`. Requires customer. Confirmation shows both parts. Atomic records: sale, items, `payments` cash 400 + allocation, `credit_ledger_entries` +270 referencing sale, movements, audit. Revenue = 670; cash collected = 400; credit given = 270.

### B5. Split payment
"300 cash 370 UPI" → tenders `[cash 300, upi 370]`, Σ must equal total (engine rejects otherwise and the assistant asks "baaki ₹X kaise?"). No credit → no customer needed → no confirmation unless total > configurable threshold.

### B6. Customer creation
- **Before**: name given (voice/text/form); phone optional.
- **During**: fuzzy duplicate check (phonetic key + phone). Close match → "Ramesh Kumar pehle se hai — wahi?" If created as part of a credit sale, it is a separate confirmed step before the sale confirmation.
- **After**: `customers`, optional `credit_ledger_entries` type `opening` (owner confirms amount), `audit_logs`.

### B7. Credit repayment

```mermaid
flowchart TD
  S["'Ramesh ne 500 diye' / profile → Record payment"] --> C{Customer resolved?}
  C -- ambiguous/none --> Q[Ask which / offer create] --> C
  C -- yes --> M{Mode?}
  M -- not said --> DM[Default cash, show chip to change]
  M --> V{Amount vs balance}
  DM --> V
  V -- "≤ balance" --> D{Same amount in last 2 min?}
  V -- "> balance" --> O["Warn: balance ₹X.<br/>Options: take ₹X / record ₹Y with ₹Y−X as advance"]
  V -- balance ≤ 0 --> AD[Offer to record as advance]
  O --> CF
  AD --> CF
  D -- yes --> DW[Duplicate warning in confirmation] --> CF
  D -- no --> CF[Confirm: 'Ramesh ₹500 cash. Baaki ₹420 bachega.']
  CF -- haan --> E[Engine: payments in + credit_ledger_entries −500<br/>+ audit + outbox — atomic]
  CF -- nahi --> X[Cancelled, nothing written]
  E --> R[Speak new balance; receipt optional]
```

Repayments are **never** sales: they create a `payment` and a negative `credit_ledger_entry`, and appear only under "Collections" in reports.

### B8. Bill corrections and cancellations
- **Draft** (not committed): edit freely; undo stack per draft.
- **Committed, same day, no stock/cash handed back** ("galat bill tha"): *Cancel sale* → confirm → `sales.status = cancelled` + reversal records: negative payment allocations / refund payment if money is returned, `credit_ledger_entries` reversal (−amount, `reverses_id`), `inventory_movements` type `sale_reversal` (+qty), audit. Original rows are untouched except status fields.
- **Edit committed bill** = cancel + new sale linked via `replaces_sale_id`. Never mutate amounts in place.
- Only owner role may cancel sales older than the current business day (P1 role check).

### B9. Returns and refunds
"Ramesh ne 1 kilo cheeni wapas ki" → find recent sale(s) containing the product for that customer (or last sale if anonymous) → choose → `sale_returns` + `sale_return_items` (qty ≤ sold − already returned, priced at **original** sale price) → refund mode: cash out / UPI out / credit note to customer ledger (−amount) → `inventory_movements` type `return` (+qty if restockable) → audit. Revenue report shows gross sales, returns, net sales.

### B10. Product creation
Explicit via form/voice ("naya saamaan: Maggi, packet, 14 rupaye") or implicit when an unknown item is billed: assistant asks rate, then "Maggi ko list mein save karun?" (default yes, one tap). Writes `products`, `product_aliases` (spoken form + transliterations), `product_prices` (effective now), audit.

### B11. Product rate updates
"Aaj se tamatar 40 kilo" → confirm "Tamatar ₹30 → ₹40/kg, aaj se" → new `product_prices` row (`effective_from = now`), previous row's `effective_to` set; past sales unaffected (they store `unit_price` snapshot). Selling at a different price inside a bill **does not** change the list price; after save the assistant may ask once "Tamatar ka rate ₹40 hi rakhun?" (replaces today's silent `rememberRates`).

### B12. Inventory purchase
"Supplier se 50 kilo chawal aaya, 2500 ka, 1000 diye" → purchase with items (qty, cost), paid 1000 cash, 1500 unpaid (supplier payable — P2 ledger; P1 records `amount_due`) → `purchases`, `purchase_items`, `inventory_movements` type `purchase` (+qty, unit_cost), `payments` direction `out`, moving-average cost updated, audit.

### B13. Stock adjustments
"Chawal 2 kilo kharab ho gaya" / stock count: requires reason (`damage`, `expiry`, `count_correction`, `self_use`, `other`). Writes `inventory_movements` type `adjustment` (±qty, cost at current average). Damage/self-use flows into net profit as stock loss.

### B14. Expense recording
"Bijli bill 800 UPI se" → category `electricity`, amount, mode, note → `expenses` + `payments` direction `out` → audit. Expenses reduce net profit and drawer cash (if cash). Owner drawings are **not** expenses (separate category `owner_drawing`, excluded from profit).

### B15. Receipt generation
Generated from committed records only (never from the draft): shop header, sale number, date/time, items (name in shop language, qty, unit, rate, amount), discount, total, tenders, credit added and new balance (credit sales), footer. Channels: on-screen, share as image/PDF via Web Share API, WhatsApp deep link with text, thermal print (P2, ESC/POS via Web Bluetooth/USB). Reprints are marked "DUPLICATE".

### B16. Daily business summary
Computed for the shop's business day (IST, midnight cutoff default):

| Figure | Definition |
|---|---|
| Gross sales | Σ completed sale totals |
| Returns | Σ return amounts |
| **Net sales (revenue)** | Gross − returns − cancelled |
| Cash sales / UPI sales / Card | Sale-allocated payments by mode |
| Credit given | Σ positive ledger entries from sales today |
| **Collections** | Σ repayments today (by mode) — not revenue |
| **Cash in drawer (expected)** | Opening cash + cash in (sales + repayments) − cash out (expenses, purchases, refunds) |
| Expenses | Σ expenses by category |
| **Gross profit** | Net sales of tracked-cost items − COGS (avg cost at sale) — labelled with coverage % |
| **Net profit** | Gross profit − expenses − stock losses |
| Outstanding | Σ positive customer balances (all time) |

Voice reply is a short version: "Aaj ₹12,400 ki bikri, 38 bill. Cash ₹8,100, UPI ₹2,300, udhaar ₹2,000. ₹1,500 wapas aaye. Kharcha ₹800."
