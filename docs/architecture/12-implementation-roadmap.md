# 12 — Implementation Roadmap

Ordering principle: **make the books trustworthy first, then widen the product, then differentiate.** Each task keeps `npm run check` and the existing e2e suite green; nothing is removed from the working prototype until its replacement passes the same tests.

Complexity: **S** ≤ 1 day · **M** 2–4 days · **L** 1–2 weeks (one engineer).

---

## P0 — Foundation
Business data model, core transaction engine, reliable billing, customer ledger, assistant integration.

| # | Task | Depends on | Acceptance criteria | Cx | Tests |
|---|---|---|---|---|---|
| P0-1 | **Commit the in-progress welcome-route work** (or drop it) so the baseline is clean | — | Working tree clean; e2e passes | S | existing e2e |
| P0-2 | **Carve out `src/core/`**: move `domain/*`, `utils/money,id,time` + ESLint boundary rule (core imports nothing from React/voice/state) | P0-1 | No behaviour change; 160 tests pass; lint fails on a forbidden import | S | existing unit |
| P0-3 | **Shared schemas (zod)** for v2 entities and commands; error-code catalogue with localized messages | P0-2 | Types generated from schemas; every `BillingError`/`LedgerError` code mapped | M | schema unit tests |
| P0-4 | **v2 domain model**: sales/sale_items/payments/allocations/credit_ledger_entries/product_prices; tenders (cash/UPI/card/credit, partial, split); discount allocation; advances | P0-3 | Doc 05 invariants hold; B2 cases 1–6, 9 pass | L | unit + fast-check properties |
| P0-5 | **Command engine** (authorise → validate → idempotency → plan → persist → events) with repository interface | P0-4 | Same command id twice ⇒ one write; injected failure ⇒ zero rows | M | engine tests with in-memory repo |
| P0-6 | **Dexie persistence** + repositories + `navigator.storage.persist()` + surfaced write failures | P0-5 | All writes transactional; quota/unavailable errors visible in UI (fixes silent save failure) | M | fake-indexeddb tests |
| P0-7 | **Legacy migration** `legacyToV2` + first-run prompt (real vs demo) + 30-day legacy backup | P0-4, P0-6 | Round-trip: balances, daily summary, bill totals identical before/after on seed and fuzzed data | M | migration tests, e2e on seeded localStorage |
| P0-8 | **Application services** (Sales, Credit, Catalog, Reports) used by **both** manual UI and assistant; store becomes UI-only state subscribed to repo events | P0-5, P0-6 | No screen calls domain or storage directly; manual and voice produce byte-identical records for the same bill | L | service tests + e2e |
| P0-9 | **Split executor** into dialog manager (follow-ups, confirmations, messages) and tools (doc 09 draft + commit + read tools for billing/credit) | P0-8 | All existing executor tests pass against the new path; tools validate with schemas | L | executor regression + tool contract tests |
| P0-10 | **Assistant state machine + persisted pending actions** with snapshot hash and 30-min expiry | P0-9 | Refresh during credit confirm ⇒ card restored, not executed; draft change ⇒ `SNAPSHOT_CHANGED` re-ask | M | state-machine unit tests |
| P0-11 | **Payment modes in UI and voice**: Cash / UPI / Card / Credit / split / partial in Billing; "400 cash baaki khate", "UPI se" | P0-8, P0-9 | Workflows B1–B5 end-to-end by voice, text and touch | M | e2e per workflow, parser tests (6 langs for mode words) |
| P0-12 | **Real-shop onboarding**: name + language required, optional starter catalogue (from current `products.ts`), guided first bill, **separate demo shop** with badge | P0-6, P0-7 | New user's books contain no seed data; demo still one tap; time-to-first-bill < 60 s in e2e | M | e2e onboarding (real & demo) |
| P0-13 | **Customer & credit completeness**: opening balance (confirmed), edit name/phone (audited), archive, advances, repayment modes | P0-8 | B6/B7 pass; balance always = Σ entries | M | unit + e2e |
| P0-14 | **Audit log** written in every command transaction + simple owner view | P0-5 | Every committing e2e journey leaves matching audit rows | S | engine tests |

**P0 exit**: all doc 11 §B2 cases 1–6, 8, 9 green; prototype acceptance values unchanged; Docker `web`-only demo works with no keys.

---

## P1 — Product readiness
Inventory, purchases, expenses, receipts, reporting, persistence (server + sync).

| # | Task | Depends on | Acceptance criteria | Cx | Tests |
|---|---|---|---|---|---|
| P1-1 | **Products module**: create/edit, aliases (auto phonetic keys), price history, explicit price-change command; replace silent `rememberRates` with post-sale prompt | P0-8 | B10, B11 pass; old sales keep old prices | M | unit + e2e |
| P1-2 | **Inventory**: opt-in tracking, movements on sale/return/cancel, adjustments with reasons, low-stock list, `getStockLevel` tool | P1-1 | Stock = Σ movements in property tests; B13 | M | unit, properties, e2e |
| P1-3 | **Purchases**: purchase entry by voice/form, moving-average cost, paid/unpaid amount, `addInventory` tool | P1-2 | B2 case 7 passes | M | unit + e2e |
| P1-4 | **Expenses**: categories, modes, threshold confirm, `recordExpense` tool | P0-8 | B14; owner drawing excluded from profit | S | unit + e2e |
| P1-5 | **Returns & cancellations**: `cancelSale`, `recordReturn`, edit-as-replace | P0-8, P1-2 | B8/B9; refund at original price | M | unit + e2e |
| P1-6 | **Receipts**: render from committed sale; share image/PDF (Web Share), WhatsApp text link, reprint marked DUPLICATE | P0-8 | Receipt totals equal stored sale; works offline | M | snapshot tests + e2e |
| P1-7 | **Reports**: day/range, sales vs collections vs credit, mode breakdown, expenses, gross/net profit with coverage, outstanding ageing, CSV export; `getDailySales`/`getBusinessSummary` tools | P1-3, P1-4, P1-5 | Every figure drill-down matches records; B16 definitions | M | unit + e2e |
| P1-8 | **API service** (Fastify + Drizzle + Postgres) with migrations, RLS, health, Docker Compose `web+api+db` | P0-3, P0-5 | `docker compose up` starts all three; RLS isolation test passes | L | Testcontainers integration |
| P1-9 | **Auth**: phone OTP (console provider default), JWT/refresh, devices + sale series, roles | P1-8 | Two shops isolated; cashier forbidden actions return `FORBIDDEN` | M | API integration |
| P1-10 | **Sync**: outbox push, pull cursor, snapshot bootstrap, conflict rules, rejected-command UX | P1-8, P1-9, P0-6 | Two-device simulation converges; duplicate pushes idempotent | L | sync simulation (nightly) + e2e offline toggle |
| P1-11 | **PWA**: installable, offline shell (Workbox), update prompt | P0-6 | Lighthouse PWA pass; app opens offline | S | e2e offline |
| P1-12 | **Staff roles UI** + optional app PIN | P1-9 | Role matrix enforced end-to-end | M | e2e |
| P1-13 | **Security hardening**: CSP, rate limits, log redaction, backup/restore runbook | P1-8 | Header scan clean; restore drill documented | S | header test, API tests |
| P1-14 | **Language QA**: native review of te/ta/mr/bn packs; new intents' phrases in all 6 | P0-11, P1-* | Reviewed sign-off per language | M | parser tests per language |

**P1 exit**: full workflow set B1–B16 by voice/text/touch; two devices sync; Docker Compose full stack and web-only demo both work.

---

## P2 — Finale differentiation
Natural multilingual voices, conversational intelligence, business insights, premium UX, real-world validation.

| # | Task | Depends on | Acceptance criteria | Cx | Tests |
|---|---|---|---|---|---|
| P2-1 | **Provider abstraction for STT/TTS** + server proxy; integrate one Indic provider (Sarvam or Bhashini) behind a flag; catalogue/customer names as phrase hints | P1-8 | Switchable in Settings; fallback to browser on failure within 1 s | M | provider contract tests, mocked |
| P2-2 | **Optional LLM NLU** via proxy, constrained to tool schemas, numeric grounding, arbitration with deterministic parser | P0-9, P2-1 | Grounding test: any non-transcript number rejected; deterministic path unchanged when LLM off | M | golden corpus both providers |
| P2-3 | **Conversational upgrades**: multi-turn corrections ("nahi, teen kilo"), pronoun/screen context, barge-in, auto-listen after clarifications | P0-10 | Dialog tests for each pattern | M | state-machine tests |
| P2-4 | **Insights** computed deterministically: slow movers, low stock forecast, top debtors ageing, day-vs-average; spoken daily close summary | P1-7 | Each insight links to source records; no fabricated text | M | unit |
| P2-5 | **Premium UX polish**: receipt designs, thermal print (ESC/POS Web Bluetooth), UPI QR with amount on screen | P1-6 | Prints on one tested printer; QR encodes shop VPA + amount | M | manual + snapshot |
| P2-6 | **Golden corpus from real shops**: record (with consent) 500+ utterances across 3 languages; CI accuracy gate | P0-9 | Baseline accuracy published; CI fails on regression | M | CI |
| P2-7 | **Pilot**: 5–10 shops, 2 weeks; incident and accuracy reporting; fixes | P1 exit | Doc 02 §5 metrics measured and reported honestly | L | field |
| P2-8 | **Supplier payables ledger** (if pilot demands) | P1-3 | Mirror of customer ledger rules | M | unit |

---

## Implementation order (critical path)

```mermaid
flowchart LR
  P01[P0-1 baseline] --> P02[P0-2 core boundary] --> P03[P0-3 schemas] --> P04[P0-4 v2 domain] --> P05[P0-5 engine]
  P05 --> P06[P0-6 Dexie] --> P07[P0-7 migration]
  P05 --> P014[P0-14 audit]
  P06 --> P08[P0-8 services] --> P09[P0-9 tools/dialog] --> P010[P0-10 state machine]
  P08 --> P011[P0-11 payment modes]
  P09 --> P011
  P07 --> P012[P0-12 onboarding]
  P08 --> P013[P0-13 credit]
  P08 --> P11[P1-1 products] --> P12[P1-2 inventory] --> P13[P1-3 purchases] --> P17[P1-7 reports]
  P08 --> P14[P1-4 expenses] --> P17
  P12 --> P15[P1-5 returns] --> P17
  P08 --> P16[P1-6 receipts]
  P03 --> P18[P1-8 API] --> P19[P1-9 auth] --> P110[P1-10 sync]
  P18 --> P21[P2-1 voice providers] --> P22[P2-2 LLM NLU]
  P17 --> P24[P2-4 insights]
  P110 --> P27[P2-7 pilot]
```

Parallelisable once P0-5 lands: API track (P1-8 → P1-10) can run alongside the client feature track (P1-1 → P1-7).

---

## Assumptions

- Team of 2–3 engineers; finale date allows P0 + most of P1. If time is short, ship **P0 + P1-1/4/5/6/7 local-only** before the server track — a correct single-device product beats a half-synced one.
- Browser STT remains acceptable for the demo; premium voice is a stretch goal.
- Shops accept phone-OTP sign-in for backup; local-only stays available without sign-in.

## Technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| Executor split regresses parser/dialog behaviour | High | Keep all existing executor tests as golden regression before refactor (P0-9) |
| IndexedDB eviction on low-storage Android | High | `storage.persist()`, quota warnings, prompt to enable backup |
| Sync edge cases | High | Append-only model, command re-execution on server, two-device simulation tests |
| Premium STT latency/cost | Medium | Optional, server-proxied, per-shop quotas, fallback |
| Scope vs finale timeline | High | Strict P0 → P1 gating; demo shop showcases only production paths |

## Unresolved decisions (need owner input)

1. **Client DB**: Dexie (recommended) vs SQLite-WASM.
2. **Hosting** for the API/Postgres (managed Postgres in ap-south-1 recommended for data residency).
3. **OTP vendor** for production.
4. **Premium voice vendor** for finale (Sarvam vs Bhashini vs Google) — needs a 1-day bake-off on our own recordings.
5. **LLM provider and whether to use one at all** for the finale; deterministic path must be demo-able alone.
6. **GST** in or out for the first paid release.
7. **Business-day cutoff** (midnight vs configurable, e.g. 3 AM for late shops).
8. **Credit limit** behaviour: warn only (recommended) or block.

## Dependencies (external)

zod, dexie, fake-indexeddb (dev), fast-check (dev), fastify, drizzle-orm, pg, pino, Testcontainers (dev), vite-plugin-pwa; optional: Sarvam/Bhashini/Google SDKs, LLM SDK — all behind interfaces, none required to run the demo.
