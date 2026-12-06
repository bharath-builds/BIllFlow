# 06 — System Architecture

## 1. Decision summary

| Decision | Choice | Why |
|---|---|---|
| Overall shape | **Local-first modular monolith**: rich client with its own DB + one backend service + Postgres | Counter must work offline; one service is enough for thousands of shops |
| Frontend | **Keep** React 19 + TS + Vite + Tailwind; keep hash router for now | Works, tested, no reason to churn |
| Shared core | Extract `src/domain`, schemas and the transaction engine into a framework-free **`core`** module used by client and server | One implementation of money rules, run in both places |
| Client storage | **IndexedDB via Dexie** (multi-table transactions, indexes, ~30 KB) replacing the single localStorage blob | Atomic multi-record writes, no 5 MB ceiling, incremental writes |
| Backend | **Node 24 + Fastify + PostgreSQL 17**, query layer **Drizzle** (typed, SQL-close) | Same language as core; Postgres gives constraints, RLS, transactions |
| Sync | Command/outbox-based push + cursor-based pull (doc 10) | Financial records are append-only, which makes sync tractable |
| Auth | Phone OTP → short-lived JWT + rotating refresh token; OTP provider pluggable, **console provider in dev/demo** | Shopkeepers have phones, not emails; demo needs no keys |
| AI/voice | Provider interfaces for STT, TTS, NLU; default = browser STT/TTS + existing deterministic parser | Works without keys; premium optional |
| Deploy | Docker Compose: `web` (nginx static), `api`, `db`. `web` alone still runs fully local (today's mode) | Preserve one-command demo |
| Not doing | Microservices, message brokers, GraphQL, Redux, SSR, native app rewrite | No need at this scale |

Alternative considered for client DB: **SQLite-WASM on OPFS** (same SQL both sides). Rejected for P0 because of bundle size (~1 MB), Safari OPFS quirks and worker plumbing; revisit if reporting queries outgrow IndexedDB indexes.

## 2. Proposed architecture

```mermaid
flowchart TB
  subgraph Client["Client — PWA (React)"]
    direction TB
    P[1 Presentation<br/>screens · components · design system]
    SP[2 Speech layer<br/>STT / TTS provider adapters<br/>browser · Sarvam · Bhashini · Google]
    AS[3 Assistant layer<br/>state machine · NLU providers<br/>deterministic parser · optional LLM<br/>context resolver · confirmation manager]
    AP[4 Application services<br/>SalesService · CreditService · CatalogService<br/>InventoryService · ExpenseService · ReportService]
    DM[5 Domain core — shared<br/>billing · ledger · pricing · inventory · costing<br/>validation · command engine]
    DA[6 Data access<br/>repositories over Dexie]
    PS[7 Persistence & sync<br/>IndexedDB · outbox · pull cursor · conflict rules]
    P --> AS
    P --> AP
    SP <--> AS
    AS -->|tool calls| AP
    AP --> DM
    AP --> DA
    DA --> PS
  end
  subgraph Server["Server — modular monolith (Fastify)"]
    direction TB
    API[HTTP API /v1<br/>auth · sync · reports · providers proxy]
    SAP[Application services — same core]
    SDM[Domain core — shared package]
    SDA[Repositories — Drizzle]
    PG[(PostgreSQL<br/>RLS by shop_id)]
    PROX[Provider proxy<br/>keeps premium API keys server-side]
    API --> SAP --> SDM
    SAP --> SDA --> PG
    API --> PROX
  end
  subgraph X["8 Security & observability (cross-cutting)"]
    AUTHZ[AuthN/Z · tenant isolation]
    AUD[Audit log]
    OBS[Structured logs · metrics · error tracking]
  end
  PS <-->|HTTPS push/pull| API
  SP -.optional.-> PROX
  AS -.optional LLM.-> PROX
  PROX -.-> EXT[(STT/TTS/LLM vendors)]
  X -.-> Client
  X -.-> Server
```

## 3. Layer responsibilities and boundaries

| # | Layer | Owns | May call | Must not |
|---|---|---|---|---|
| 1 | Presentation | Rendering, local UI state, forms | Application services (manual), Assistant (voice/text) | Touch repositories or domain directly |
| 2 | Speech | Audio capture, STT/TTS adapters, VAD, barge-in | Provider proxy (optional) | Interpret meaning |
| 3 | Assistant | Conversation state machine, NLU, entity resolution, clarification, confirmations, response text | Application services via **tools** only | Compute money, write records |
| 4 | Application services | Use cases, authorisation, idempotency, orchestration of one command | Domain, repositories | Contain UI text or provider calls |
| 5 | Domain core | Pure rules, validation, write plans, invariants | Nothing (pure) | I/O of any kind |
| 6 | Data access | Repositories, queries, transactions | Persistence | Business rules |
| 7 | Persistence & sync | IndexedDB/Postgres schemas, outbox, cursors, migrations | Server sync API | Business rules beyond conflict policy |
| 8 | Security & observability | AuthN/Z, tenant scoping, audit, logs, metrics | All | — |

**Voice, text and manual converge at layer 4.** A tap on "Cash" calls `SalesService.confirmSale(...)`; "cash" spoken calls the assistant, which calls the `confirmSale` tool, which calls the same `SalesService.confirmSale(...)`. Today manual draft edits already call domain functions directly while voice goes through `Exec`; the refactor routes both through services.

## 4. Mapping existing code → target modules

| Today | Target | Action |
|---|---|---|
| `src/domain/billing.ts` | `core/domain/billing` | Move; add tenders, discount allocation |
| `src/domain/ledger.ts` | `core/domain/credit` + `core/domain/sales` | Split sale commit from credit ledger; add advances |
| `src/domain/catalog.ts` | `core/domain/catalog` | Replace `rememberRates` with explicit price commands |
| `src/domain/reports.ts` | `core/domain/reports` | Extend definitions (doc 05 §4) |
| `src/domain/reminders.ts` | `core/domain/reminders` | Keep |
| `src/utils/money.ts`, `id.ts`, `time.ts` | `core/lib` | Keep; `newId` → UUIDv7 |
| `src/voice/{normalizer,numbers,matcher,parser,languages}` | `assistant/nlu/deterministic` | Keep; output becomes `ToolProposal`s |
| `src/voice/{recognition,synthesis,speechText}` | `speech/providers/browser` | Wrap behind `SttProvider` / `TtsProvider` |
| `src/state/executor.ts` | Split → `assistant/dialog` (follow-ups, confirmations, message text) + `app/services/*` (commits) | Biggest refactor; keep its tests as regression |
| `src/state/voiceController.ts` | `assistant/conversation` state machine | Formalise states (doc 08) |
| `src/state/store.ts` | UI store (keeps `useSyncExternalStore`) subscribing to repository change events | Remove data ownership from the store |
| `src/storage/persistence.ts` | `persistence/legacy` (one-time migration reader) + `persistence/dexie` | Keep validator for import |
| `src/data/seed.ts`, `products.ts` | `demo/` — only used to create the demo shop; `products.ts` aliases also seed a **starter catalogue** the user can opt into | Separate demo from real |

Proposed source layout (single repo, npm workspaces introduced in P1 when the API arrives):

```
packages/core/        domain, schemas (zod), command engine, money/time libs — no React, no DOM
apps/web/             current src/ (presentation, speech, assistant, app services, dexie)
apps/api/             fastify, routes, drizzle schema, migrations, provider proxy
docs/architecture/
```
Until P1, `src/core/` inside the current package with an ESLint `no-restricted-imports` rule enforcing "core imports nothing from UI/voice/state".

## 5. Technology evaluation

| Current | Keep? | Note |
|---|---|---|
| React 19 / Vite 8 / TS 6 | Keep | |
| Tailwind v4 + custom design tokens | Keep | No redesign now |
| Hand-rolled store | Keep, slimmed | Data moves to repositories; store keeps UI state |
| Hash router | Keep for P0; consider TanStack Router in P1 if deep links/params grow | |
| Web Speech API | Keep as default provider | Not offline in Chrome; disclose |
| localStorage | **Replace** with IndexedDB (Dexie); keep a legacy reader | Quota, atomicity, scale |
| nginx static | Keep for `web`; add `api` container | |
| Vitest / Playwright | Keep; add API integration tests with Testcontainers Postgres | |
| New: zod | Add | Shared schemas for tools, API, storage validation |
| New: Dexie | Add | |
| New: Fastify, Drizzle, pg, pino | Add (server only) | |
| New: vite-plugin-pwa (Workbox) | Add (P1) | Installable, offline shell |

## 6. Runtime modes

| Mode | Containers | Data | Keys | Use |
|---|---|---|---|---|
| **Local-only** | `web` | IndexedDB on device | None | Today's behaviour; hackathon demo; single-device shops |
| **Synced** | `web` + `api` + `db` | Device + Postgres | None required (console OTP in dev) | Pilot / production |
| **Premium voice** | + provider keys in `api` env | same | STT/TTS/LLM keys server-side | Finale differentiation |

The client detects the API via `/api/v1/health`; absent → local-only, with a Settings notice "Backup is off".

## 7. Cross-cutting concerns

- **Errors**: domain errors are typed codes (doc 05 §5) → localized message; infrastructure errors → retry with backoff (sync), user-visible banner only when action is needed. Storage write failures are surfaced (fixes today's silent failure).
- **Logging**: client keeps a ring buffer of the last 500 structured events (no PII) attachable to a support report; server logs JSON via pino with `shop_id`, `command_id`, `request_id`.
- **Metrics**: command latency, STT latency, NLU outcome (resolved / clarified / failed), sync lag, confirmation abandonment.
- **Feature flags**: per-shop JSON in `shop_preferences` (inventory tracking, premium voice, LLM NLU).
- **i18n**: existing `languages/*` packs remain the single source for UI and assistant text.
