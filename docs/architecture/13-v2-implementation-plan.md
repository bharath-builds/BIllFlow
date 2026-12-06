# 13 — V2 Implementation Plan: Onboarding, Product Intelligence, Personalized Assistant

> Status: **approved; Phases 1–4 built.** Sections marked **[DONE]** describe what exists; the rest is the plan.
> Budget: ₹0. Every dependency below is open source or on a free tier; none is required to launch the app.
> Builds on docs 01–12. Where this plan differs from them, this plan wins.

## 1. Audit recap (what V2 starts from)

| Area | State on 2026-12-04 |
|---|---|
| Prototype | Preserved on branch **`hackos-finale-prototype`** (commit `5a6bc77`) **[DONE]** |
| Frontend | React 19 + TS + Vite + Tailwind; Instrument Serif / DM Sans / Noto Indic fonts already bundled — design direction in the brief matches what exists |
| Business logic | Pure TS domain (`src/domain`), integer paise, milli-unit quantities, ledger-derived balances, reversals; 162 unit tests |
| Voice | Browser STT/TTS; deterministic 6-language parser with phonetic + Levenshtein product matching (`src/voice/matcher.ts`) — this already is levels 1–3 of the retrieval hierarchy, for a hard-coded catalogue |
| Products | 12 seeded products with hand-written aliases. No import, no explicit creation, no price history, no stock |
| Multi-tenancy | **[DONE today]** Supabase project connected: `shops` owned by `auth.users`, 6 tables with Row Level Security by shop owner, immutability triggers, no delete policies; email+password sign-in and debounced cloud backup from Settings. Verified: second user sees 0 rows, anon denied, amount edits rejected |
| Gaps for V2 | Registration/onboarding, real catalogues, import, alias store, learning, local LLM/STT/TTS providers, shop memberships, assistant persistence |

## 2. Key decisions (recommended)

| # | Decision | Recommendation | Why / trade-off |
|---|---|---|---|
| D1 | Backend | **Supabase (free tier) — Postgres + Auth + RLS + RPC functions**; no separate Node API for now | Already connected; RLS gives database-level tenant isolation; Postgres functions give atomic multi-table commits. Free tier: 500 MB DB, 50k MAU, pauses after 7 days idle (wake from dashboard) |
| D2 | Offline | **Local-first stays**: IndexedDB copy per shop, engine runs on device, idempotent sync to Supabase | Counter must not wait for network. Financial rows are append-only so sync is safe (doc 10) |
| D3 | Registration | **Email + password and email magic-link/OTP (free, Supabase built-in)**. Mobile number stored as business contact only | Mobile OTP needs a paid SMS gateway — the brief forbids paid deps and simulated OTP, so mobile login is **not offered** until a free/sponsored SMS route exists. Supabase's built-in email sender is rate-limited (a few/hour) — fine for pilot; free SMTP (e.g. Brevo free tier) optional |
| D4 | Tenant context | `shop_id` comes **only** from the authenticated session (membership lookup). Tools never accept `shop_id`; the LLM never sees it | Isolation cannot depend on prompts |
| D5 | Retrieval | Levels 1–3 in TypeScript on-device (extend existing matcher; JS equivalent of RapidFuzz scoring — token-set ratio + Jaro-Winkler + phonetic key). Level 4 (embeddings) **deferred**, evaluated in Phase 4 with `multilingual-e5-small` via transformers.js or pgvector | Works offline and on phones; no Python runtime needed in the browser |
| D6 | LLM | **Qwen3-4B via Ollama** (Apache-2.0, ~2.6 GB Q4) on the Mac, optional; browser calls `localhost:11434` through a provider adapter. Phones and Docker use the deterministic parser | Local LLM is realistic on Apple Silicon, not on a ₹10k Android. The app must be complete without it |
| D7 | STT | Browser (default) + **whisper.cpp server** (MIT) optional, with shop vocabulary passed as the initial prompt. IndicConformer evaluated, not committed (needs Python/NeMo) | Honest wording: "vocabulary hints", never "trained on your catalogue" |
| D8 | TTS | Browser (default) + **Indic Parler-TTS** (Apache-2.0) optional, run as a local Python service on the Mac; Kokoro only for en/hi (it lacks te/ta/mr/bn); Edge TTS experimental, off by default | Parler is slow on CPU; benchmark before choosing (Phase 7) |
| D9 | Spreadsheets | **SheetJS CE** from the official CDN tarball (Apache-2.0; the npm-registry copy is outdated with known advisories) + **Papa Parse** (MIT) for CSV | Both run in the browser — files never leave the device until confirmed import |
| D10 | Scan a list | **Tesseract.js** (Apache-2.0) for printed lists, results go through the same preview/validation as CSV. Handwriting marked **beta**; optional local vision model (Qwen2.5-VL via Ollama) evaluated later | Handwritten OCR quality is poor with free tools — do not oversell |
| D11 | Product IDs | UUID internally + human **product code** per shop (`P001`, `P002`…) unique per shop | Brief's "P001" is a display code; UUIDs are needed for offline creation |
| D12 | Quantities | Keep integer milli-units (`bigint qty_milli`) | Already exact and tested; equivalent to decimal(…,3) |

## 3. Onboarding workflow

```mermaid
flowchart TD
  W[Welcome] --> R[Register: full name + email + password<br/>or email magic link]
  R --> V{Email confirmed?}
  V -- not yet --> VW[Check-your-email screen<br/>resend · change email] --> V
  V -- yes --> L[Language: 6 native-script cards<br/>▶ preview each available voice]
  L --> S[Shop setup: shop name · category · owner name<br/>currency INR · optional address/contact<br/>voice or form]
  S --> C{How do you want to add products?}
  C -->|Excel/CSV| IMP[Import engine]
  C -->|Scan list| OCR[OCR → same preview]
  C -->|Voice| VP[Conversational product creation]
  C -->|Manual| MP[Quick add form]
  C -->|I'll do this later| SK[Empty catalogue<br/>+ optional category starter pack]
  IMP & OCR & VP & MP & SK --> PI[Product intelligence init<br/>real steps with real counts]
  PI --> AI[Assistant introduction<br/>what you can say · how corrections work]
  AI --> FB[Guided first real bill]
  FB --> H[Main workspace]
```

Rules: every step after Shop setup is skippable; progress is saved after each step so a closed app resumes where it stopped; category starter packs (e.g. grocery: rice, dal, sugar… **without prices**) are optional suggestions, never pre-priced — prices are always asked.

## 4. Catalogue import engine

```mermaid
flowchart LR
  U[Upload .xlsx/.csv<br/>size ≤ 5 MB, ≤ 10k rows] --> P[Parse in browser<br/>SheetJS / Papa Parse]
  P --> D[Detect header row + columns<br/>synonym dictionary in 6 languages]
  D --> M[Mapping screen<br/>auto-mapped, user can change]
  M --> N[Normalize<br/>trim · numbers · ₹ · Indic digits · units]
  N --> VAL[Validate per row<br/>name required · prices ≥ 0 · unit known]
  VAL --> DUP[Duplicates<br/>within file + vs catalogue]
  DUP --> PV[Preview: valid / warning / error<br/>inline fix]
  PV --> CF[Confirm<br/>existing: skip · update price · new variant]
  CF --> IM[Import in batches of 200<br/>import_job + import_rows]
  IM --> SUM[Summary: imported · skipped · failed<br/>downloadable error CSV]
  SUM --> PI[Alias generation]
```

- Required: product name + selling price **or** unit (price may be left empty → asked at first sale). Everything else optional.
- Header synonyms (examples): name ← `item, product, product name, item name, saamaan, सामान, वस्तु, వస్తువు, பொருள்`; selling price ← `rate, selling price, sale price, mrp, bhav, दाम, ధర, விலை`; opening stock ← `quantity, qty, opening stock, available stock, stock, मात्रा`.
- Units normalized to `kg g l ml piece packet dozen box bundle` (`kgs, kilo, किलो, కిలో` → kg).
- "Update" on an existing product creates a **new price-history row**; it never edits past sales. Opening stock creates an `inventory_movements` row of type `opening` linked to the import job.
- Progress is real: rows processed / total, from the batch loop.
- A sample template (`billflow-products-template.xlsx` + `.csv`) is downloadable.

## 5. Product intelligence and retrieval

```mermaid
flowchart TD
  IN[Utterance] --> NZ[Normalize: NFC · Indic digits · numbers · units<br/>existing normalizer + numbers]
  NZ --> INT[Intent + product mentions<br/>deterministic parser · LLM only if needed]
  INT --> L1[L1 exact: name · code · SKU · barcode · approved alias]
  L1 -->|miss| L2[L2 normalized: transliteration to Latin key<br/>spacing · punctuation · case]
  L2 -->|miss| L3[L3 fuzzy: token ratio + Jaro-Winkler + phonetic]
  L3 -->|weak| L4[L4 semantic — optional, off by default]
  L1 & L2 & L3 & L4 --> RK[Candidate ranking<br/>score · gap to runner-up · shop usage frequency · context]
  RK --> DEC{Decision}
  DEC -->|one clear winner| OK[Resolve product id]
  DEC -->|several plausible| ASK["Which rice — Sona Masoori ₹60 or Basmati ₹120?"]
  DEC -->|none| NEW["Not in your list — create it or pick one?"]
  OK --> BIZ[Business engine: price from DB, stock check, totals]
```

- **Generic-name rule**: an alias that maps to more than one active product (e.g. "rice", "chawal") is stored as **shared** and always produces a clarification, never an auto-pick.
- Alias generation per product: deterministic first (transliteration to/from 5 Indic scripts via the existing matcher tables, a curated multilingual grocery dictionary of ~300 common items, spacing/plural variants); optional Qwen3 suggestions. All generated aliases are `status = suggested`; collision check against the shop's other products; `approved` automatically only when collision-free and deterministic, otherwise shown for review.
- Contextual resolution (L5): the LLM receives **only the top ≤5 candidates** (id, name, price, unit) and must return one of those ids or "ask"; any other id is rejected.
- Prices, stock and balances always come from the database at execution time — never from the prompt or an embedding.

## 6. Continuous learning

```mermaid
sequenceDiagram
  actor U as Shopkeeper
  participant A as Assistant
  participant R as Retrieval
  participant DB as Shop DB (RLS)
  U->>A: "Add two kilos small rice"
  A->>R: resolve("small rice")
  R-->>A: weak match → Sona Masoori (0.62)
  A-->>U: "Do you mean Sona Masoori Rice?"
  U->>A: "Yes, always call it small rice"
  A->>DB: saveProductAlias(product, "small rice", lang, source=user_correction, status=approved)
  DB-->>A: ok (no collision)
  A-->>U: "Sure, I'll remember that for your shop."
  Note over R,DB: next time "small rice" is an L1 exact hit
```

Learned only from **explicit confirmations** ("haan, wahi" plus an explicit "always"/"yaad rakho", or the alias editor). Never from low-confidence transcripts or cancelled/unconfirmed financial actions. Learnable: product nicknames, customer nicknames, preferred units per product ("doodh" = packet), frequent combinations (suggestions only). Settings → "What your assistant knows" lists, edits and deletes them.

## 7. Database additions (Supabase, all with `shop_id` + RLS via membership)

`profiles` (user full name), `shop_memberships` (replaces `shops.owner_id` ownership check; role owner/staff), `shop_preferences` (category, currency, language, voice), `product_categories`, `products` (+ code, sku, barcode, brand, category_id, unit, track_stock, min_stock), `product_aliases` (alias, normalized_key, lang, source `seed|generated|import|user_correction|manual`, status `suggested|approved|rejected`, is_shared, confirmed_by, created_at), `product_price_history` (selling + purchase, effective_from/to), `product_import_jobs`, `product_import_rows` (raw jsonb, mapped jsonb, status, errors), `inventory_movements`, `customers`, `customer_aliases`, `sales`, `sale_items` (price + cost snapshot), `payments`, `credit_ledger_entries`, `assistant_sessions`, `assistant_messages` (30-day transcript retention), `pending_actions`, `learned_preferences`, `audit_logs`.

Isolation: one SQL helper `is_member(shop_id)` used by every policy; atomic commits (`commit_sale`, `import_products_batch`, `save_alias`) as `security invoker` Postgres functions so RLS still applies inside them. The tables created today become the migration source and are dropped after data moves (V2 migration with a verification step).

```mermaid
erDiagram
  USERS ||--o{ SHOP_MEMBERSHIPS : joins
  SHOPS ||--o{ SHOP_MEMBERSHIPS : has
  SHOPS ||--|| SHOP_PREFERENCES : has
  SHOPS ||--o{ PRODUCTS : owns
  PRODUCT_CATEGORIES ||--o{ PRODUCTS : groups
  PRODUCTS ||--o{ PRODUCT_ALIASES : "called"
  PRODUCTS ||--o{ PRODUCT_PRICE_HISTORY : "priced"
  PRODUCTS ||--o{ INVENTORY_MOVEMENTS : moves
  PRODUCT_IMPORT_JOBS ||--o{ PRODUCT_IMPORT_ROWS : contains
  PRODUCT_IMPORT_ROWS |o--o| PRODUCTS : creates
  SHOPS ||--o{ CUSTOMERS : serves
  CUSTOMERS ||--o{ CUSTOMER_ALIASES : "called"
  SALES ||--|{ SALE_ITEMS : contains
  SALE_ITEMS }o--|| PRODUCTS : of
  SALES ||--o{ PAYMENTS : "paid by"
  CUSTOMERS ||--o{ CREDIT_LEDGER_ENTRIES : owes
  ASSISTANT_SESSIONS ||--o{ ASSISTANT_MESSAGES : has
  ASSISTANT_SESSIONS ||--o{ PENDING_ACTIONS : awaits
  SHOPS ||--o{ LEARNED_PREFERENCES : learns
  SHOPS ||--o{ AUDIT_LOGS : records
```

## 8. Assistant architecture (hybrid)

Deterministic parser handles simple commands (target: >85% of turns, ~5 ms). The LLM is called only when the parser returns unknown/partial, for corrections, multi-clause sentences or conversational product creation. The LLM gets: the utterance, the last 6 turns, current screen/draft summary, and **retrieved** candidates — never the whole catalogue. It returns tool proposals validated by zod; numeric grounding rejects any price/qty/stock not present in the utterance or a tool result. Tools from the brief (`searchProducts`, `resolveProduct`, `getProductDetails`, `createProduct`, `updateProductPrice`, `saveProductAlias`, `removeProductAlias`, `createBillDraft`, `addBillItem`, `updateBillItem`, `removeBillItem`, `findCustomer`, `confirmSale`, `getStockLevel`, `getOutstandingBalance`) are added to the doc 09 catalogue with the same contract shape; none accepts a shop id.

Conversational product creation: "Add sugar, I buy at 38, sell at 45, 50 kilo stock" → extracted fields shown as a preview card → confirm → `createProduct` + price history + opening movement. Missing fields → ask only for selling price (required) and unit; never guess.

## 9. Fallback and deployment modes

| Mode | What runs | Needs |
|---|---|---|
| Docker / no credentials | Static app, local-only data, deterministic parser, browser voice | Nothing |
| Cloud | + Supabase auth, sync, multi-tenant | Free Supabase project (connected) |
| Local AI (Mac) | + Ollama Qwen3-4B, whisper.cpp, Parler-TTS services on localhost | ~8 GB free RAM, ~6 GB disk |
Each AI provider has a health check; failure within 1.5 s → deterministic/browser path, with a small "basic mode" indicator.

## 10. Phases (each completed and tested before the next)

| Phase | Deliverable | Acceptance (summary) | Size |
|---|---|---|---|
| 1 | Audit + this plan | Approved | **[DONE — this doc]** |
| 2 | Auth + multi-tenant shop setup: register/confirm/sign-in, memberships, preferences, onboarding steps W→R→L→S, voice preview | 3 test shops created; RLS tests prove isolation of every table; no seed data in real shops | **[DONE]** — see §12 |
| 3 | Product DB + import engine + template + manual/quick add + price history + opening stock movements | All brief import cases (bad mappings, dupes, negatives, empty rows, 5k-row file) pass; summary counts exact | **[DONE]** — see §13 |
| 4 | Retrieval L1–L3 + alias generation + collision handling + ambiguity clarification; L4 evaluated and reported | Retrieval accuracy measured on a 300-utterance set across 3 shops/3 languages; ambiguous names always clarify | **[DONE]** — see §14 |
| 5 | Learning: alias/nickname/unit learning from explicit confirmations + "What your assistant knows" screen | "small rice" learned in shop A is unknown in shop B; deleting it stops matching | **[DONE]** — see §15 |
| 6 | Assistant: state machine, tools, Ollama provider, conversational product creation, grounding | LLM-off and LLM-on produce identical books for the scripted journeys; invented numbers rejected | **[DONE]** — see §16 |
| 7 | Speech providers: whisper.cpp + vocabulary prompt, Parler-TTS, benchmarks on this Mac | Published latency/WER/RAM table; fallback < 1.5 s | **[DONE, Parler-TTS not run]** — see §17 |
| 8 | Guided first real bill (cash/UPI, stock check, receipt) | Cancel leaves no sale/movement; retry with same command id creates one sale; price change appears in next bill | **[DONE]** — see §18 |
| 9 | UI polish, tests, docs (brief §17 list), performance | Full checklist in brief §15 green | **[DONE]** — see §19 |

## 11. Questions to approve

1. **Mobile-number login** — accept email-only registration for now (no free SMS)?
2. **Offline-first** (recommended) vs. online-only with Supabase as the only store (simpler, but billing stops without internet).
3. **Local AI target** — the Mac runs Ollama/whisper/Parler for demos; phones use deterministic + browser voice. OK?
4. **Branch** — continue V2 on `architecture-redesign` (which now also holds today's Supabase backup work), merging to `main` per phase?

## 12. Phase 2 — what was built

| Item | Where |
|---|---|
| Migrations: profiles (auto-created from sign-up name), shop profile columns (category, owner, INR, address, contact), `shop_memberships` (owner added by trigger), `shop_preferences`, membership-based RLS via `is_member()`, ownership not transferable, memberships not writable by clients, no deletes | `supabase/migrations/0003_*.sql`, `0004_*.sql` (`npm run db:migrate`) |
| Onboarding: Welcome → Account (create / sign in, email confirmation screen, resend) → Language (native scripts, per-language voice availability, ▶ preview) → Shop setup (voice dictation per field, validation) → workspace | `src/screens/Onboarding.tsx` |
| Real shops start with **empty books**; the demo is a separate shop on the device; each shop's books are saved under their own key; demo reset hidden for real shops; storage write failures are shown | `src/data/seed.ts` (`createEmptyData`), `src/storage/persistence.ts`, `src/state/store.ts` |
| Cloud: shop created only by onboarding; signing in on another phone restores that shop; the demo is never uploaded; saved changes back up automatically | `src/cloud/sync.ts`, `src/components/CloudBackup.tsx` |
| Works with no keys: builds without Supabase settings skip the account step and keep a local shop | e2e runs this way |

Tests: `npm test` (166 unit), `npm run test:e2e` (10, built without keys, incl. real-shop setup), `npm run test:db` (6 live checks with three shops A/B/C inside a rolled-back transaction: per-table isolation, per-shop prices, cross-shop read/write/update blocked, no ownership transfer, amounts immutable, no deletes, anon denied).

Not verified by automation: the real email sign-up/confirmation round trip (needs a real inbox). Known gaps for later phases: the Home "Try …" hint still uses demo phrasing (Phase 8); the catalogue, assistant-introduction and first-bill steps are Phases 3 and 8.

## 13. Phase 3 — what was built

| Item | Where |
|---|---|
| Product fields: per-shop code (P001…), SKU, barcode, category, brand, purchase price, GST rate (recorded only, bills do not add tax yet), low-stock level, stock tracking | `src/types`, `src/domain/catalog.ts` |
| **Price history**: every selling/purchase price change is a new record with its source (`manual`, `import`, `bill`); a product's first price is recorded too | `src/domain/inventory.ts` (`diffPrices`, `initialPrices`) |
| **Stock movements**: `opening` (import), `sale` (saved bill, converted to the product's unit), `sale_reversal` (reversed bill), `adjustment` (stock recounted in an import). Stock on hand is the sum of movements; nothing is overwritten | `src/domain/inventory.ts`, `src/domain/ledger.ts` |
| **Import engine**: Excel (.xlsx/.xls via SheetJS, loaded only when needed) and CSV (own parser: quotes, BOM, `,` `;` tab); heading row found under title rows; column headings recognised in English, Hindi, Telugu, Tamil, Marathi, Bengali; values cleaned (₹, Rs, `/-`, `60/kg`, Indian-script digits, unit words like kgs/किलो/pkt, pack sizes, GST %) | `src/import/read.ts`, `fields.ts`, `values.ts` |
| Plan before saving: every row is `create`, `update`, `skip`, `error` or `empty`, with the reason; `created + updated + skipped + failed + empty = rows`. Duplicates in the file keep the first row; products already in the list are **kept**, **updated** (price change recorded, stock recount as an adjustment) or **added as a separate product**; other names already used by another product are left out with a note; a column that mostly fails to read is flagged as a likely wrong mapping | `src/import/plan.ts` (`planImport`) |
| Apply in one update with real progress (batches of 250); one import record per file; downloadable CSV of rows not imported; template CSV; limits 5 MB and 10,000 rows | `applyImport`, `problemReportCsv`, `templateCsv` |
| Screens: catalogue step after shop setup (Import / Add one by one / Later; photo and voice listing are stated as not available yet), Import screen (choose file → match columns → check with exact counts → progress → summary), Products page Import button, stock and code per product, purchase price, generated names shown in the edit sheet | `src/screens/CatalogueSetup.tsx`, `ImportProducts.tsx`, `Products.tsx` |
| Local data v2 (migration from v1 adds empty history/movements/import records, assigns codes and regional names) | `src/storage/persistence.ts` |
| Cloud: migration `0006` adds product columns, `product_price_history`, `inventory_movements`, `product_import_jobs` (membership RLS, no deletes, amounts and counts unchangeable by trigger, import counts must add up) | `supabase/migrations/0006_catalogue_and_stock.sql`, `src/cloud/mapping.ts` |

Deviation from §7: import rows are not stored as `product_import_rows`; the import record keeps the counts and the shop downloads the per-row report. Opening stock and price records link to the import by id.

Tests: `tests/import.test.ts` (21) — cell parsing, CSV parsing, heading recognition in five languages, title-row detection, mapping errors, **bad mapping** warning, template import, **empty rows**, **negative/unreadable prices and stock** with row numbers, products without a price, **duplicates** in file and in catalogue (skip/update/variant), **5,000-row file** with exact counts and progress (under 0.1 s on this Mac), Excel through SheetJS, file limits, price history and stock through sale and reversal, cloud round-trip. `tests/db` checks the new tables are isolated per shop and unchangeable.

## 14. Phase 4 — what was built and measured

Retrieval (`src/voice/parser.ts`, `productIndex` / `matchProduct`):

| Level | What matches | Score |
|---|---|---|
| L1 exact | a name the product has, in any script ("chawal", "चावल") | 1 |
| L2 normalised | same phonetic key across spellings ("chaaval", "chawal") | 1 |
| L3 word | one word (3+ letters) of a multi-word name ("basmati", "tata") | 0.85 |
| L3 fuzzy | close phonetic match (edit distance on keys) | 0–1 |

- **A shared name always asks.** Every product that fits equally well is offered (up to 4), named with the shop's price: "Sona Masoori Rice ₹60 ya Basmati Rice ₹120? Kaun sa?". The reply can be the name, the position (pehla … chautha, first … fourth, and the same in other languages) or the price ("120").
- A longer exact name beats a shorter one inside it ("chai patti" over "chai"). A near match competes with near matches within 0.08.
- **Regional name generation** (`src/domain/aliases.ts`): a fixed offline dictionary maps words in a product's name to everyday names in six languages (rice → chawal, biyyam, బియ్యం, arisi, அரிசி, tandul, chal …; also dal, sugar, oil, flour, tea, salt, milk, biscuit, potato, onion, soap, tomato, eggs, ghee, besan, sooji, bread, curd, jaggery). Generated names are stored apart from the names the shop typed (`autoAliases`). **Collision handling:** a name the shop typed for a product always wins over a generated name of another product; generated names shared by several products make the assistant ask.
- The index is built once per product list and cached, so a 5,000-product shop is not re-indexed for every word.

**Accuracy (synthetic set, `tests/retrieval.test.ts`).** 300 typed utterances: three shops built through the import path (Kirana in Telugu, vegetables in Hindi, a Tamil store), 25 ways of naming products per shop (English, regional names in Latin and native script, 12 deliberate misspellings such as "pyas", "lasun", "kurd") × 4 sentence shapes, 40 of them names shared by two products.

| Shop | Right first time | Right after a confirmation | Wrong product | Not found |
|---|---|---|---|---|
| Kirana, Telugu | 100 | 0 | 0 | 0 |
| Vegetables, Hindi | 92 | 8 | 0 | 0 |
| Stores, Tamil | 96 | 4 | 0 | 0 |
| **All** | **288 / 300 (96.0%)** | 12 | **0** | 0 |

Shared names asked which product: **40 / 40**. The confirmations are misspellings ("pyas", "lasun", "kurd") matched to the right product with lower confidence, so the item is added and highlighted for the shopkeeper to confirm. This set was written by us and is typed text: it does not measure speech recognition, and real shop vocabulary will be harder. Phase 7 should repeat the measure on recorded speech.

**L4 (semantic, embeddings) — evaluated, not built.** On this set L1–L3 leave no product unfound and pick no wrong product, so embeddings would add a model download of tens of megabytes (multilingual-e5-small via transformers.js) and slower first use on phones for no measured gain. Where L4 could help — descriptive requests ("the cheaper rice", "the oil in the blue bottle") — the right answer is the clarification flow plus learning (Phase 5) and the assistant (Phase 6). Revisit if the speech-based measure in Phase 7 shows misses that L1–L3 cannot fix.

Not built in Phase 4 (later phases): learning names from the shopkeeper's confirmations (Phase 5), ranking by how often the shop sells each product (needs sales history per product; Phase 5), choosing by context such as the last product discussed (Phase 6).

## 15. Phase 5 — learning from confirmations

- **What is learned.** Three kinds of thing, per shop only (`LearnedItem` in `src/types/index.ts`, logic in `src/domain/learning.ts`): another name for a product ("lambu" → Sona Masoori Rice), a customer's nickname, and the unit a product is sold in when no unit is said.
- **When.** Only when the assistant asked ("Do you mean X?", "which one?", "Do you mean Ramesh?") and the shopkeeper both confirms *and* says to remember ("haan, hamesha", "yaad rakho", "always", and the same in te/ta/mr/bn). A plain "yes" bills it once and learns nothing. Nothing is learned from a low-confidence match or reply, a cancelled action, or a money action that was not confirmed: a nickname heard during "Pappu ne 200 diye" is saved only when the payment itself is confirmed.
- **Matching.** Learned names are treated as the shop's own names (exact match, score 1) with the Phase 4 collision rules: a name is refused if it already means another product (its own names or another learned name) or, for nicknames, another customer or a product. Equal matches are ranked by how often this shop sold each product (non-voided bills).
- **Screen.** Settings → "What your assistant knows" (`src/components/AssistantKnowledge.tsx`) lists everything learned, grouped; each item can be edited or forgotten, and items can be added by hand. Forgetting stops matching at once.
- **Storage.** Local AppData v3 (`learned`), migrated from v2 in `src/storage/persistence.ts`. Supabase `learned_items` (migration 0007): membership RLS; no client deletes (delete and truncate revoked); forgetting sets `status = 'deleted'`; a trigger stops an item from being moved to another product or kind, and a deleted item from being changed. Mapping in `src/cloud/mapping.ts`.
- **Tests.** `tests/learning.test.ts` (14): shop A's "small rice" is unknown in shop B; forgetting stops matching; nothing learned without "remember", from a cancel, or from an unconfirmed payment; collisions refused; ranking by sales. Live: `tests/db/isolation.dbtest.ts` — another shop cannot read or write shop A's learned items, deletes are refused, the trigger holds.

## 16. Phase 6 — assistant state machine, tools, optional local LLM, product creation

- **State machine.** The executor's `PendingAction` is the conversation state (documented in `src/assistant/assist.ts`). New states: `confirm_customer`, `confirm_learn`, `create_product` (asks for name, then price, then unit, then shows a preview to confirm).
- **Product creation by voice.** "new product Tata Salt, 28 rupees a packet, stock 50" / "naya product gud, 38 mein kharida, 45 mein bechna, 20 kilo stock" / Telugu, Tamil, Marathi, Bengali equivalents (`src/assistant/productCreation.ts`). An amount in rupees with no buy/sell word is the selling price; a bare number with no word saying what it is is never guessed — the assistant asks. Nothing is added until the shopkeeper confirms the preview; an existing name is not added twice; opening stock is a stock movement.
- **Tools.** `src/assistant/tools.ts`: product details, stock level, product search (max 5), customer search (max 3), outstanding balance — read-only.
- **Local LLM (optional, off by default).** `OllamaProvider` (`src/assistant/llm.ts`), settings in Settings → Local AI (device-only, `localStorage`). The model is called only when the deterministic parser did not understand and nothing is pending. It sees at most 5 product and 3 customer candidates and must answer JSON. `validateProposal` rejects: not JSON, unknown action, a product or customer id not in the lists, **any number not said in the sentence**, bad values. An accepted proposal becomes the same command the parser would build, with LLM-picked items highlighted for the shopkeeper to confirm. It cannot remove items, save bills or move money on its own: those still go through the normal confirmations.
- **Deviation:** the plan named Qwen3-4B; this Mac has `qwen2.5:3b` (default) and `qwen2.5:7b` installed, so those were measured instead (no new download).
- **Measured** (`npm run test:live`, needs Ollama running): the scripted journeys give identical books with the model on and off. On 10 sentences the parser does not understand: qwen2.5:3b — 3/10 proposals accepted, 0.2–0.7 s each, 2 invented numbers rejected; qwen2.5:7b — 5/10 accepted, 0.7–4.2 s. No money moved in any case. A wrong "remove item" proposal from the 3B model led to removing that action from the model's choices.
- **Tests.** `tests/assistant.test.ts` (22) with a fake model: identical books, every rejection reason, fallback when the model is slow or down, product creation in several languages.

## 17. Phase 7 — speech providers and benchmarks

- **whisper.cpp** (`src/voice/whisper.ts`): optional, chosen in Settings → Local AI. The shop's vocabulary (learned names first, then product names, customers, other names; ≤ 600 characters) is sent as the prompt. If `whisper-server` does not answer within 1.5 s the app uses the browser's recognition. Audio is recorded in the browser, stops on silence, and is resampled to 16 kHz WAV.
- **Benchmark** (`tests/live/speech.livetest.ts`, `WHISPER_MODELS=… npm run test:live`). Speech was **synthesised** with the macOS voices Lekha (hi), Rishi (en), Geeta (te), Vani (ta) — not recorded from people — so this is a lower bound on difficulty in some ways (clean audio) and harsher in others (synthetic accents). 10 sentences per language, through the real parser and the Phase 4 shops. "Wrong" means a different product was put on the draft (the shopkeeper sees it before choosing Cash/UPI/Udhaar; nothing is saved without that).

| Model | Lang | Vocabulary hint | Right | After confirm | Wrong | Not found | Mean latency |
|---|---|---|---|---|---|---|---|
| typed text (baseline) | hi / en / te / ta | — | 9 / 10 / 7 / 8 | 1 / 0 / 3 / 2 | 0 | 0 | — |
| ggml-small | hi | no / yes | 5 / 9 | 2 / 0 | 1 / 0 | 2 / 1 | 632 / 563 ms |
| ggml-small | en | no / yes | 9 / 9 | 0 / 0 | 0 / 0 | 1 / 1 | 226 / 572 ms |
| ggml-small | te | no / yes | 1 / 7 | 0 / 0 | 2 / 0 | 7 / 3 | 5026 / 774 ms |
| ggml-small | ta | no / yes | 5 / 6 | 2 / 1 | 0 / 1 | 3 / 2 | 308 / 267 ms |
| large-v3-turbo q5_0 | hi | no / yes | 7 / 6 | 2 / 2 | 0 / 1 | 1 / 1 | 1058 / 1087 ms |
| large-v3-turbo q5_0 | en | no / yes | 9 / 9 | 0 / 0 | 0 / 0 | 1 / 1 | 1000 / 1041 ms |
| large-v3-turbo q5_0 | te | no / yes | 4 / 8 | 1 / 0 | 2 / 1 | 3 / 1 | 1390 / 1347 ms |
| large-v3-turbo q5_0 | ta | no / yes | 4 / 6 | 2 / 1 | 1 / 1 | 3 / 2 | 1047 / 1173 ms |

  whisper-server load: 0.5 s for both; memory 688 MB (small), 766 MB (large-v3-turbo q5_0). System voices take 0.4–0.54 s to synthesise a sentence.

- **What it shows.** The vocabulary hint is the biggest gain (Telugu with ggml-small: 1 → 7 right). With the hint, whisper often writes Indian words in Latin letters ("lesson 2 kg" for लहसुन), so word error rate against native script goes *up* even when retrieval gets better; WER above 100% comes from extra words. Speech still puts wrong products on the draft (up to 1–2 in 10 for te/ta), unlike typed text (0) — so the draft and its confirmations remain essential. **Recommendation:** ggml-small with the hint on a laptop (fast, ~0.7 GB); large-v3-turbo is not clearly better here. Repeat with recorded shopkeeper speech before drawing firm conclusions.
- **Parler-TTS (Indic) not benchmarked.** It needs PyTorch and model downloads (several GB); per the working rules that download needs the owner's approval first. The app keeps using the device's voices.

## 18. Phase 8 — guided first real bill

- **Guide on Home** (`src/components/FirstBill.tsx`) for a real shop with products and no bills: add an item (example built from the shop's own first product, e.g. "Tata Salt 1 packet"), check the bill, take payment, see the receipt. Steps tick only when they really happened. Home's "Try …" examples also use the shop's own products.
- **UPI** bills (`commitCashBill(…, 'upi')`, voice "UPI" / "UPI se diya"; "Ramesh ne UPI se 200 diye" is still a repayment). UPI is counted in sales but not in cash in the drawer. Supabase migration 0008 allows `method = 'upi'` and still requires a customer for credit bills.
- **Stock check**: selling more than is in stock warns ("only 10 kg in stock") but does not block; the movement is still recorded.
- **Receipt** (`src/domain/receipt.ts`, `src/components/ReceiptSheet.tsx`): after every saved bill and from Transactions. Print (prints only the receipt, 80 mm wide) or WhatsApp (opens `wa.me` with the text; the shopkeeper chooses who to send it to — nothing is sent by the app).
- **Tests** (`tests/firstbill.test.ts`, 8): cancel leaves no sale and no movement; saving the same draft twice creates one sale; a price change appears in the next bill and old bills keep their price; UPI; stock warning; receipt text. e2e: `e2e/firstbill.spec.ts`.

## 19. Phase 9 — polish, tests, performance

- **Performance** (`tests/performance.test.ts`): 5,000 products with a learned name — first utterance (builds the index) 22 ms, then 4.2 ms per utterance on this Mac.
- **Bundle**: main chunk 771 kB (224 kB gzip) vs 713 kB (208 kB gzip) at the end of Phase 4 with the same settings: +16 kB gzip for Phases 5–9. Most of the main chunk is React DOM and supabase-js; SheetJS stays a separate chunk loaded only for Excel files. Splitting supabase-js out is a possible later step.
- **Honesty fixes**: setup no longer says adding products by voice is "not available" (it now is); reading a photo of a price list is still labelled not available.
- **e2e** for the new flows: first bill by UPI with receipt, teach/use/forget a learned name, Local AI settings.
