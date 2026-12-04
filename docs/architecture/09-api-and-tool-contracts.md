# 09 — API and Tool Contracts

Two kinds of contracts:
1. **Assistant tools** — typed functions the assistant (and UI) call in-process on the client. They wrap application services.
2. **HTTP API** — server endpoints for auth, sync, reports and the provider proxy.

All schemas are defined once in `core/schemas` with zod and exported as TypeScript types and JSON Schema (the JSON Schema is what an LLM provider receives).

## 1. Common types

```ts
type Paise = number;          // integer, safe range enforced (≤ 9e15)
type Milli = number;          // integer milli-units
type Id = string;             // UUIDv7
type Lang = 'hi'|'te'|'ta'|'mr'|'bn'|'en';
type Unit = 'kg'|'g'|'l'|'ml'|'piece'|'packet'|'dozen'|'box'|'bundle';
type Mode = 'cash'|'upi'|'card'|'bank'|'other';
type Role = 'owner'|'manager'|'cashier';

interface ToolCall<I> { tool: string; commandId: Id; input: I; source: 'voice'|'text'|'manual'; }
type ToolResult<O> =
  | { ok: true;  data: O; events: DomainEvent[] }
  | { ok: false; error: { code: ErrorCode; message: string; details?: Record<string, unknown>; retryable: boolean } }
  | { ok: false; needs: Clarification }               // missing/ambiguous slot
  | { ok: false; confirm: ConfirmationRequest };      // consequential: caller must confirm

interface ConfirmationRequest { pendingId: Id; kind: string; summary: Record<string, unknown>; snapshotHash: string; expiresAt: string; }
interface Clarification { slot: string; question: string; options?: { id: string; label: string }[]; }
```

Read tools never require `commandId`. Mutating tools require it; a repeated `commandId` returns the first result.

## 2. Tool catalogue

`Auth` column: minimum role. `C` = returns `confirm` on first call; caller re-invokes `confirmPending(pendingId)` to execute.

### Draft tools (local, no books touched)

| Tool | Input | Output | Auth | Validation / errors |
|---|---|---|---|---|
| `createBillDraft` | `{ customerId?: Id }` | `{ draftId, lines: [], totalPaise: 0 }` | cashier | Max 10 open drafts → `TOO_MANY_DRAFTS` |
| `addBillItem` | `{ draftId, productRef: { productId?: Id; spoken?: string }, qtyMilli?: Milli, unit?: Unit, price?: { paise: Paise; kind: 'total'\|'rate' }, uncertain?: boolean }` | `{ line: DraftLine, draft: DraftSummary }` | cashier | Unknown product → `needs: product` or `needs: rate`; ambiguous → `needs: choose_product`; `INVALID_QTY`, `INVALID_RATE`, `TOO_MANY_ITEMS`; existing product on draft → replaces line (existing behaviour) unless `mode:'append'` |
| `updateBillItem` | `{ draftId, lineId, qtyMilli?, unit?, unitPricePaise? }` | `{ line, draft }` | cashier | `ITEM_NOT_FOUND`, `INVALID_QTY`, `INVALID_RATE`, incompatible unit → `UNIT_MISMATCH` |
| `removeBillItem` | `{ draftId, lineId }` | `{ draft }` | cashier | `ITEM_NOT_FOUND` |
| `applyDiscount` | `{ draftId, amountPaise?: Paise, percent?: number }` (exactly one) | `{ discountPaise, draft }` | cashier | `DISCOUNT_EXCEEDS_SUBTOTAL`, `INVALID_DISCOUNT`; manager+ above shop max % (P1) |
| `undoDraft` | `{ draftId }` | `{ draft }` | cashier | `NOTHING_TO_UNDO` |
| `parkDraft` / `resumeDraft` / `discardDraft` | `{ draftId }` | `{ draft? }` | cashier | — |

### Commit tools

| Tool | Input | Output | Auth | Confirm | Errors |
|---|---|---|---|---|---|
| `confirmSale` | `{ draftId, tenders: { mode: Mode\|'credit'; amountPaise: Paise; reference?: string }[], customerId?: Id, tenderedCashPaise?: Paise }` | `{ saleId, number, totalPaise, changePaise, creditAddedPaise, customerBalancePaise?, receiptId }` | cashier | C if any credit, or total > shop threshold | `EMPTY_BILL`, `TENDER_MISMATCH`, `CUSTOMER_REQUIRED`, `UNCERTAIN_LINES`, `DUPLICATE_SALE` (returns existing), `CREDIT_LIMIT_EXCEEDED` (warning in confirm) |
| `createCustomer` | `{ name: string, phone?: string, openingBalancePaise?: Paise }` | `{ customerId, similar: CustomerSummary[] }` | cashier (opening balance: manager) | C from voice; C if similar exist or opening balance | `INVALID_NAME`, `INVALID_PHONE` |
| `recordRepayment` | `{ customerId, amountPaise, mode: Mode, reference?: string, allowAdvance?: boolean }` | `{ paymentId, balanceBeforePaise, balanceAfterPaise }` | cashier | C always | `INVALID_AMOUNT`, `NOTHING_OWED` (unless allowAdvance), `OVERPAYMENT`, `DUPLICATE_SUSPECTED` (warning) |
| `cancelSale` | `{ saleId, refundMode?: Mode, reason?: string }` | `{ saleId, reversedEntries: Id[] }` | cashier same day / manager after | C | `NOT_FOUND`, `ALREADY_REVERSED`, `FORBIDDEN` |
| `recordReturn` | `{ saleId, items: { saleItemId: Id; qtyMilli: Milli; restock: boolean }[], refundMode: Mode\|'credit_note' }` | `{ returnId, amountPaise }` | cashier | C | `RETURN_EXCEEDS_SOLD` |
| `reversePayment` | `{ paymentId, reason? }` | `{ reversalId }` | manager | C | `ALREADY_REVERSED` |
| `createProduct` | `{ name, unit, unitPricePaise?, aliases?: string[], trackStock?: boolean, openingStockMilli?: Milli, unitCostPaise?: Paise }` | `{ productId }` | manager (cashier during billing, flagged) | C from voice | `DUPLICATE_PRODUCT` (with match), `INVALID_UNIT` |
| `updateProductPrice` | `{ productId, unitPricePaise, effectiveFrom?: string }` | `{ priceId, previousPaise }` | manager | C | `INVALID_RATE` |
| `addInventory` (purchase) | `{ supplierId?, items: { productId; qtyMilli; unitCostPaise }[], paidPaise: Paise, mode: Mode, billRef? }` | `{ purchaseId, stock: { productId; qtyMilli }[] }` | manager | C | `INVALID_QTY`, `PAID_EXCEEDS_TOTAL` |
| `adjustStock` | `{ productId, deltaMilli, reason: 'damage'\|'expiry'\|'count_correction'\|'self_use'\|'other', note? }` | `{ movementId, stockMilli }` | manager | C | `REASON_REQUIRED` |
| `recordExpense` | `{ category, amountPaise, mode, note? }` | `{ expenseId }` | cashier | C above threshold | `INVALID_AMOUNT`, `INVALID_CATEGORY` |
| `confirmPending` | `{ pendingId, snapshotHash }` | result of the underlying tool | as underlying | — | `PENDING_EXPIRED`, `SNAPSHOT_CHANGED` (re-ask) |
| `cancelPending` | `{ pendingId }` | `{}` | any | — | — |

### Read tools

| Tool | Input | Output | Auth |
|---|---|---|---|
| `findCustomer` | `{ query: string, limit?: 5 }` | `{ matches: { customerId, name, phone?, balancePaise, score }[] }` | cashier |
| `findProduct` | `{ query: string, limit?: 5 }` | `{ matches: { productId, name, unit, unitPricePaise?, score }[] }` | cashier |
| `getOutstandingBalance` | `{ customerId }` | `{ balancePaise, lastEntries: LedgerEntrySummary[], oldestUnpaidDays? }` | cashier |
| `getStockLevel` | `{ productId }` | `{ tracked, qtyMilli?, unit, lowStock: boolean }` | cashier |
| `getDailySales` | `{ date?: 'YYYY-MM-DD' }` | `DailySummary` (doc 04 §B16) | cashier (profit fields: manager) |
| `getBusinessSummary` | `{ from, to }` | `{ netSales, collections, creditGiven, expenses, grossProfit?, netProfit?, profitCoverage, topProducts[], outstandingAgeing }` | manager |
| `getReceipt` | `{ saleId }` | `Receipt` | cashier |

### Authorization rules
- Every tool checks: active membership in `shopId`, role ≥ required, device not revoked.
- Cashier cannot: change list prices outside a draft, cancel prior-day sales, reverse payments, see profit, change settings, export data.
- Owner-only: staff management, provider keys, data export/import, delete demo shop.

## 3. Error codes (shared)

`INVALID_QTY, INVALID_RATE, INVALID_AMOUNT, INVALID_DISCOUNT, DISCOUNT_EXCEEDS_SUBTOTAL, TOO_MANY_ITEMS, EMPTY_BILL, ITEM_NOT_FOUND, UNIT_MISMATCH, TENDER_MISMATCH, CUSTOMER_REQUIRED, UNCERTAIN_LINES, DUPLICATE_SALE, CREDIT_LIMIT_EXCEEDED, NOTHING_OWED, OVERPAYMENT, DUPLICATE_SUSPECTED, NOT_FOUND, ALREADY_REVERSED, RETURN_EXCEEDS_SOLD, DUPLICATE_PRODUCT, DUPLICATE_CUSTOMER, INVALID_NAME, INVALID_PHONE, INVALID_UNIT, INVALID_CATEGORY, REASON_REQUIRED, PAID_EXCEEDS_TOTAL, PENDING_EXPIRED, SNAPSHOT_CHANGED, FORBIDDEN, STORAGE_FULL, STORAGE_UNAVAILABLE, RATE_LIMITED, PROVIDER_UNAVAILABLE`

Each code has a localized message in every language pack and a `retryable` flag.

## 4. HTTP API (server)

Base `/api/v1`, JSON, HTTPS only. Auth: `Authorization: Bearer <access JWT>` (15 min), refresh token (30 days, rotating, httpOnly cookie for web). Every request carries `X-Device-Id`; mutating requests carry `Idempotency-Key`.

| Method & path | Purpose | Body / query | Response |
|---|---|---|---|
| `GET /health` | Liveness + mode detection | — | `{ ok, version }` |
| `POST /auth/otp/request` | Send OTP | `{ phone }` | `{ requestId }` (rate-limited 3/10 min/phone) |
| `POST /auth/otp/verify` | Verify, issue tokens | `{ requestId, code, deviceLabel }` | `{ accessToken, user, shops[] }` |
| `POST /auth/refresh` / `POST /auth/logout` | Token lifecycle | — | — |
| `POST /shops` | Create shop | `{ id, name, lang }` (client id) | `{ shop, membership, device: { saleSeries } }` |
| `POST /shops/:id/devices` | Register device | `{ deviceId, label }` | `{ saleSeries }` |
| `POST /shops/:id/members` | Invite staff (owner) | `{ phone, role }` | `{ membership }` |
| `POST /shops/:id/sync/push` | Upload commands | `{ commands: Command[] }` (≤ 200) | `{ results: { commandId, status: 'applied'\|'duplicate'\|'rejected', error?, serverRows? }[] }` |
| `GET /shops/:id/sync/pull` | Download changes | `?since=<seq>&limit=500` | `{ changes: SyncChange[], nextSeq, hasMore }` |
| `GET /shops/:id/snapshot` | Bootstrap a new device | — | streamed NDJSON of all tables + `seq` |
| `GET /shops/:id/reports/summary` | Large-range reports | `?from&to` | `BusinessSummary` |
| `GET /shops/:id/export` | Full export (owner) | `?format=json\|csv` | file |
| `POST /providers/stt` | Proxy premium STT | audio stream / chunked | transcript |
| `POST /providers/tts` | Proxy premium TTS | `{ text, lang, voice }` | audio |
| `POST /providers/nlu` | Proxy LLM interpretation | `{ text, context, tools }` | `Interpretation` |

Rate limits (per user, token bucket): auth 3/10 min; sync push 60/min; provider proxy 30/min STT, 60/min TTS, 30/min NLU; global 600/min. 429 with `Retry-After`.

The server **re-executes** pushed commands through the same core engine; it does not trust client-computed totals. A command whose server result differs from the client's (e.g., balance) is applied as computed by the server and the client reconciles on pull.

## 5. Versioning

- Tool and API schemas carry `schemaVersion`. Additive changes only within a major; `/api/v2` for breaking changes.
- Client sends `X-App-Version`; server can return `426 Upgrade Required` for unsupported versions, while pushes from old clients are still accepted if the command schema is known (never lose offline data).
