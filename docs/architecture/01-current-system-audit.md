# 01 — Current System Audit

> Status: **Audit of the HackOS Round 2 prototype** at commit `5a6bc77` plus the uncommitted "welcome page" routing change in the working tree.
> Baseline on 2026-12-04: `vitest` 160/160 tests passing, `tsc -b` clean.
> Legend used across all docs: **[EXISTS]** works today · **[PARTIAL]** present but incomplete · **[SIMULATED]** demo-only / seeded · **[MISSING]** not present · **[PROPOSED]** new design.

---

## 1. Summary verdict

BillFlow is a **well-engineered single-device prototype**, not a throwaway demo. The financial core is careful: integer paise, integer milli-quantities, half-up rounding, balances derived from an append-only ledger, reversals instead of deletes, idempotent credit-bill commit, explicit confirmation for udhaar and repayments, and a deterministic multilingual parser with no LLM touching money.

What it is **not** yet is a product a real shop can run on:

| Gap | Why it blocks production |
|---|---|
| All data lives in **one `localStorage` JSON blob** on one browser | Clearing the browser, switching phones or a 5 MB quota loss destroys the shop's books. No backup, no multi-device. |
| A real shop **always starts with demo data** | Onboarding ("Start billing" or "Try Demo") only patches settings; Sharma Kirana's products, Ramesh/Sunita/Imran and their udhaar are loaded for everyone. There is no clean "my shop" path. |
| Payment modes are **cash or credit only** | No UPI/card, no partial payment at sale time, no split payment. |
| **No inventory, purchases, expenses, cost prices** | So no stock, no gross/net profit, no reorder signals. |
| **No receipts** | Nothing to hand or send the customer for a sale. |
| **No server, auth, tenant model or audit log** | Cannot sync, cannot add staff, cannot prove who changed what. |
| Executor is a **600-line class mixing NLU follow-ups, orchestration, domain calls and message text** | Hard to extend to new modules or plug an LLM provider into. |

The right move is **evolve, not rewrite**: keep the domain modules, parser and UI; introduce a proper transaction engine, local database, sync and a backend behind it.

---

## 2. Technology stack

| Layer | Today | Notes |
|---|---|---|
| UI | React 19, TypeScript 6, Vite 8, Tailwind v4, lucide-react | Hash routing (`src/state/router.ts`), no router library. |
| State | Hand-written external store with `useSyncExternalStore` (`src/state/store.ts`) | Single immutable `UiState`; every data change triggers a full `saveData`. |
| Domain | Pure TS modules in `src/domain/` | Framework-free, unit tested. Reusable on a server as-is. |
| Voice in | Browser Web Speech API (`src/voice/recognition.ts`) | One utterance per tap. Chrome/Edge send audio to Google — "offline" voice is not actually offline. |
| Voice out | `speechSynthesis` with voice ranking (`src/voice/synthesis.ts`) | Device-dependent quality. |
| NLU | Deterministic parser (`src/voice/parser.ts`, `normalizer`, `numbers`, `matcher`, `languages/*`) | 6 languages, code-mixing, phonetic + Levenshtein matching. |
| Persistence | `localStorage['billflow:data']`, versioned, validated, de-duplicated on load, backup-then-reseed on corruption (`src/storage/persistence.ts`) | Migrations map exists but is empty (`SCHEMA_VERSION = 1`). |
| Backend | **None** | `.env.example` states no env vars needed. |
| Deploy | Multi-stage Dockerfile → nginx static on :3000, `/healthz`, Permissions-Policy for mic | `docker compose up --build` works with no keys. |
| Tests | Vitest (9 files, 160 tests), Playwright (2 specs, 10 tests) | Acceptance test asserts brief values ₹665 → ₹620 → ₹680 → ₹670 etc. |

---

## 3. Existing architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (single device)"]
    MIC[Microphone] --> REC[voice/recognition.ts<br/>Web Speech API]
    KB[Typed text / demo chips] --> ST
    BTN[Buttons / forms] --> ST
    REC -->|final transcript + confidence| VC[state/voiceController.ts]
    VC --> ST[state/store.ts<br/>submitText / runCommand]
    ST --> PARSER[voice/parser.ts<br/>normalizer · numbers · matcher · languages]
    PARSER -->|VoiceCommand| EXEC[state/executor.ts<br/>Exec class: follow-ups,<br/>confirmations, orchestration, messages]
    ST -->|manual draft edits bypass executor| DOM
    EXEC --> DOM[domain/*<br/>billing · ledger · catalog · reports · reminders]
    DOM -->|new AppData| ST
    ST -->|JSON.stringify whole AppData| LS[(localStorage<br/>billflow:data)]
    ST --> UI[screens/* + components/*]
    VC --> TTS[voice/synthesis.ts<br/>speechSynthesis]
  end
  NGINX[nginx :3000 static bundle] -.serves.-> Browser
  REC -.audio (Chrome/Edge).-> GSPEECH[(Browser vendor<br/>speech service)]
```

---

## 4. Screens, routes and navigation

| Route | Screen | What it does | Status |
|---|---|---|---|
| `#/welcome` (uncommitted) / first run | `Onboarding.tsx` | Shop name, language, mic permission, spoken replies, "Try Demo" / "Start billing" / "Skip" | [PARTIAL] — every path lands in the seeded demo shop |
| `#/` | `Home.tsx` | Greeting, big mic, today's figures, 7-day chart, guided demo (if `demoMode`) | [EXISTS] |
| `#/billing` | `Billing.tsx` | Draft bill: product search, qty steppers, rate edit, discount, Cash / Add to Udhaar, undo | [EXISTS] |
| `#/customers`, `#/customers/:id` | `Customers.tsx` | List with balances, add customer, profile with ledger history, record payment, reminder | [EXISTS] — no edit name, no archive, no opening balance entry |
| `#/transactions` | `Transactions.tsx` | Daily summary (revenue / cash received / repayments / outstanding), activity feed, filters, reversal | [EXISTS] |
| `#/settings` | `Settings.tsx` | Shop name, language, voice picker + rate + preview, demo toggle, export JSON, reset demo data | [EXISTS] |
| Overlays | `AssistantSheet`, `PendingPanel`, `ReminderSheet`, `DemoGuide`, `Toast`, `MicButton` | Conversation log, pending confirmation UI, reminder drafting | [EXISTS] |

Uncommitted working-tree change (not to be disturbed): adds a `welcome` route, "Back to shop" link on onboarding, and welcome links on Home, Sidebar and Settings, plus an e2e test for it.

---

## 5. Operation traces (UI → persistence)

### 5.1 Voice bill: "Daal 2 kilo 180, chawal 5 kilo 300"
1. `MicButton` → `voiceController.startListening()` → `recognition.listen(locale)`.
2. `onFinal(text, confidence)` → `store.submitText(text, 'voice', confidence)`.
3. `executor.runText` → `parser.parseCommand` → normalise → fold numbers → split segments → `matchProduct` per segment → `VoiceCommand{intent:'ADD_MULTIPLE_ITEMS', items}`.
4. `Exec.run` → `followUp` (none pending) → `addItems`: for each item, resolve unit conversion, remembered rate or price kind (total vs rate); may stop and set `pending` (`need_rate`, `choose_product`, `price_kind`) with the remaining queue.
5. `withDraft` pushes the previous draft to `draftHistory` (max 30) and returns new `AppData`.
6. `store.apply` → `set({data})` → `saveData` writes the **entire** AppData to localStorage → listeners re-render → `navigate('billing')`.
7. `voiceController.respond` speaks the localized message via `speechSynthesis`.

### 5.2 Cash sale
`saveCashBill()` → `runCommand('SAVE_CASH_BILL')` → `Exec.saveCash` → uncertainty gate (all `uncertain` lines must be confirmed) → `ledger.commitCashBill`: duplicate check by `draft.id`, `finalizeBill`, `catalog.rememberRates` (silently updates product rates), increments `billCounter`, new empty draft → single `setItem`. **No confirmation step for cash.**

### 5.3 Credit (udhaar) sale
`"Ramesh ke khate mein daal do"` → `SAVE_CREDIT_BILL{customer}` → uncertainty gate → customer must be explicitly named (never falls back to last customer — good) → unknown name → `create_customer` pending → confirm → `confirm_credit` pending (shows previous / bill / new balance) → `CONFIRM` → `commitCreditBill(data, customerId, now, expectedDraftId)` produces bill + ledger `credit` entry + new draft in one `AppData` → one `setItem`.

### 5.4 Repayment
`"Ramesh ne 200 diye"` → `RECORD_PAYMENT` → resolves customer (falls back to `lastCustomerId`) → rejects if nothing owed, caps overpayment to balance with a warning, flags same-amount payment within 2 minutes → `confirm_payment` → `recordPayment` creates `Payment` + negative ledger entry. Repayments count as cash received, not revenue (correct).

### 5.5 Reversal / undo
Voice "undo": first pops `draftHistory`; if empty, offers to reverse the last committed bill or payment (`confirm_reverse`). `reverseBill` marks `voidedAt` and, for credit bills, appends an equal-and-opposite `reversal` ledger entry. Whole-document only — no partial returns.

### 5.6 Daily summary
`reports.dailySummary` iterates all bills and payments, excluding voided, bucketed by IST `dayKey`. Revenue = cash + credit bills; cash received = cash bills + repayments; outstanding = sum of positive balances. Correct separation.

---

## 6. Capability matrix

| Area | Capability | Status | Evidence |
|---|---|---|---|
| Billing | Multi-item voice add, qty/rate update, remove, discount (₹ and %), clear, draft undo | [EXISTS] | `domain/billing.ts`, `executor.ts` |
| Billing | Price-kind disambiguation (line total vs per-unit rate) | [EXISTS] | `resolveItem` |
| Billing | Unit conversion g↔kg, ml↔l, dozen→piece | [EXISTS] | `utils/money.ts convertQty` |
| Billing | Hard limits (qty, rate, 100 items) | [EXISTS] | `LIMITS` |
| Billing | Uncertain-line gate before save | [EXISTS] | `uncertainGate` |
| Payments | Cash | [EXISTS] | |
| Payments | UPI / card / other modes | [MISSING] | `PaymentMethod = 'cash' \| 'credit'` |
| Payments | Partial payment at sale, split payment | [MISSING] | |
| Payments | Advance / overpayment as customer credit | [MISSING] | overpayment rejected |
| Credit | Ledger-derived balances, credit bills, repayments, reversals | [EXISTS] | `domain/ledger.ts` |
| Credit | Opening balance entry by user | [MISSING] | only seeded (`seed.ts`) |
| Credit | Reminder draft → WhatsApp/SMS deep link | [EXISTS] | nothing is sent automatically |
| Customers | Create (voice/manual), phone validation, duplicate-name block | [EXISTS] | |
| Customers | Edit name, merge, archive | [MISSING] | |
| Products | 12 seeded products, aliases in 6 scripts, remembered rates | [SIMULATED] | `data/products.ts` — catalogue is demo content |
| Products | Create product explicitly, edit, price history | [PARTIAL] | products only auto-created from unknown bill lines via `rememberRates` |
| Inventory | Stock levels, movements, adjustments | [MISSING] | |
| Purchases / expenses | — | [MISSING] | |
| Reports | Today summary, 7-day chart, activity feed | [EXISTS] | |
| Reports | Profit, product-wise sales, date range | [MISSING] | no cost data |
| Receipts | Print / share / PDF | [MISSING] | |
| Assistant | Deterministic intents (21), follow-ups, confirmations, last-customer context | [EXISTS] | |
| Assistant | Screen-aware context, multi-turn memory beyond one pending action, LLM provider | [MISSING] | `ConversationContext` = `{pending, lastCustomerId}` |
| Assistant | Pending state survives refresh | [MISSING] | `ctx` is in memory only |
| Voice | STT/TTS via browser | [EXISTS] | Firefox: no STT; Safari partial |
| Voice | Pluggable providers (Sarvam, Bhashini, Google, Azure) | [MISSING] | |
| Data | Versioned schema, validation, corruption recovery, dedupe, JSON export | [EXISTS] | |
| Data | Import / restore, cloud backup, sync | [MISSING] | |
| Security | Auth, roles, tenant isolation, audit log | [MISSING] | |
| Ops | Docker, healthcheck, security headers | [EXISTS] | no CSP header |
| Demo | Guided 9-step demo through the real parser, labelled as simulation | [SIMULATED] — honestly labelled | `DemoGuide.tsx`, `data/examples.ts` |

---

## 7. Hardcoded, duplicated, disconnected

**Hardcoded / simulated**
- Seed shop "Sharma Kirana Store", 12 products, three customers with opening balances, 8 previous-day bills (`src/data/seed.ts`, `src/data/products.ts`). Used for every first run, including real shops.
- Duplicate-payment window fixed at 2 minutes; match thresholds `MATCH_MIN 0.6`, `MATCH_CONFIDENT 0.8`, `LOW_CONFIDENCE 0.6` are constants, not tuned on real audio.
- Reminder copy and all assistant messages are templates per language (`languages/*.ts`) — good for determinism, but non-Hindi copy is flagged in README as needing native review.
- Phone validation is India-mobile only (`normalizePhone`).

**Duplicated logic**
- Line total computed both in `makeItem` (`lineTotal`) and inline in `Exec.resolveItem` (`Math.round(qty*rate/1000)`) — same formula, two places.
- Customer lookup exists in `ledger.findCustomerByName` (exact), `parser.resolveCustomer` (fuzzy) and `Exec.resolveCustomer` (by id/last) with different semantics.
- Manual draft edits (`store.draftEdit`) call domain functions directly while voice edits go through `Exec`; both converge on `withDraft`, but validation error → message mapping is implemented twice (toast table in store vs `m.invalid` in executor).
- Manual "add customer" goes `store.addCustomer → ledger.createCustomer`, bypassing the executor and producing different error text.

**Disconnected / implicit**
- `rememberRates` silently rewrites a product's rate when a bill is saved at a different price. There is no price history, no audit, and no "was this a one-off discount or a new rate?" question.
- Product creation is a side effect of saving a bill with an unknown item; the user never explicitly creates products.
- `demoMode` only toggles the guided demo UI; it does not separate demo data from real data.
- Conversation exchanges (`exchanges`) and pending actions are not persisted.
- `Bill.number` comes from a single `billCounter` — safe on one device, collides with two.

---

## 8. Data model today

```ts
AppData {
  version, settings: ShopSettings,
  products: Product[]        // rate stored on product, no history
  customers: Customer[]
  bills: Bill[]              // items embedded, method cash|credit, voidedAt
  ledger: LedgerEntry[]      // opening|credit|payment|reversal, signed paise
  payments: Payment[]        // repayments only
  draft: DraftBill, draftHistory: DraftBill[], billCounter
}
```

Strengths: integer units; ledger is source of truth for balances; reversals append rather than delete; the draft id doubles as the bill idempotency key.

Weaknesses: denormalised items; no shop/user id on any record (single tenant implied); `Payment` conflates "repayment" with the general idea of money received; no inventory movements; no audit trail separate from financial ledger; whole-blob writes on every keystroke-level draft edit (O(n) in all history).

---

## 9. Error handling

- Domain throws typed errors (`BillingError`, `LedgerError` with codes); executor maps them to localized messages. Good.
- Unknown commands never mutate data (explicit default branch). Good.
- Storage: write failures return `false` and are **ignored by the store** (`set()` doesn't check `saveData`'s return). Quota exhaustion would silently stop saving. **High-severity gap.**
- Corrupted storage → backup key + reseed with a toast. Good, but restoring the backup is manual (devtools).
- Voice errors mapped to plain-language messages with fallback to typing. Good.

---

## 10. Security and privacy

- No accounts; data never leaves the device except speech audio sent by Chrome/Edge to the browser vendor (README discloses this).
- No CSP header in `nginx.conf` (X-Content-Type-Options, Referrer-Policy and Permissions-Policy are set).
- Customer phone numbers stored in plaintext in localStorage (acceptable for local-only; not for a server).
- Reminders open `wa.me` / `sms:` links — user taps send; nothing automated. Good.
- No audit of who performed a reversal or edited a rate.

---

## 11. Scalability limits

| Limit | Threshold |
|---|---|
| localStorage quota | ~5 MB per origin ≈ roughly 10–15k bills at current item shape before writes start failing silently |
| Full re-serialisation on every change | Draft edits grow linearly slower with history size |
| Reports scan all bills/payments | Fine to ~10⁴ records in-browser; no indexes |
| One device, one user | Hard limit |

---

## 12. What to preserve

1. **`src/domain/*`** — move to a shared package used by both client and server; extend rather than rewrite.
2. **`src/voice/*` parser stack** — becomes the default, offline, deterministic NLU provider.
3. **Money/quantity representation** (paise, milli-units, half-up) — adopt as the data-model standard.
4. **Confirmation semantics** (credit, payment, reversal, uncertainty gate) — formalise as tool policies.
5. **UI screens and design system** — do not redesign now; add modules into the same shell.
6. **No-keys Docker demo** — keep as a hard requirement.
7. **Test suite and acceptance values** — keep green throughout migration.
