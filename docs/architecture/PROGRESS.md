# BillFlow V2 — progress and handoff

Last updated: 4 Dec 2026. Branch: `architecture-redesign`. The plan and the detail of what each phase built are in [13-v2-implementation-plan.md](13-v2-implementation-plan.md) (§12 Phase 2, §13 Phase 3, §14 Phase 4).

## Status by phase

| Phase | What | Status |
|---|---|---|
| 1 | Audit, architecture docs 01–13 | Done, pushed |
| 2 | Accounts, multi-tenant shops, onboarding (Welcome → Account → Language → Shop), cloud backup | Done, pushed |
| 2b | Products page (add, edit, remove by archiving) | Done, pushed |
| 3 | Product fields and codes, Excel/CSV import engine and screens, template, price history, stock movements, catalogue setup step | Done, pushed |
| 4 | Retrieval L1–L3, shared names always ask (up to 4 options with prices), regional name generation with collision rules; accuracy measured; L4 evaluated and not built | Done, pushed |
| 5 | Learning names, nicknames and units from explicit confirmations; "What your assistant knows" screen | **Next** |
| 6 | Assistant state machine, tools, optional Ollama, conversational product creation | Planned |
| 7 | Speech providers (whisper.cpp, Parler-TTS) and benchmarks; repeat the accuracy measure on recorded speech | Planned |
| 8 | Guided first real bill (cash/UPI, stock check, receipt) | Planned |
| 9 | UI polish, docs, performance | Planned |

## Checks at the end of Phase 4

| Check | Command | Result |
|---|---|---|
| Lint, typecheck | `npm run lint`, `npm run typecheck` | Clean |
| Unit tests | `npm test` | 204 pass |
| End-to-end (built without Supabase keys) | `npm run test:e2e` | 11 pass |
| Live database isolation (rolled back) | `npm run test:db` | 7 pass |
| Build | `npm run build` | OK; SheetJS is a separate chunk loaded only for Excel files |
| Supabase migrations | `npm run db:migrate` | 0001–0006 applied |

Retrieval accuracy (synthetic, typed, 300 utterances, 3 shops, 3 languages): 288 right first time (96%), 12 right after a confirmation, 0 wrong, 40/40 shared names asked. Written by us, so an optimistic baseline.

## Where things are

- Data model: `src/types/index.ts` (AppData v2: `priceHistory`, `movements`, `importJobs`; Product `code`, `autoAliases`, stock fields). Local migration v1→v2 in `src/storage/persistence.ts`.
- Catalogue: `src/domain/catalog.ts`, `src/domain/inventory.ts`, `src/domain/aliases.ts` (regional name dictionary).
- Import: `src/import/` (`read.ts`, `fields.ts`, `values.ts`, `plan.ts`); screens `src/screens/ImportProducts.tsx`, `CatalogueSetup.tsx`, `Products.tsx`.
- Retrieval: `src/voice/parser.ts` (`productIndex`, `matchProduct`, `parseChoiceIndex`); choice question in `src/state/executor.ts` (`chooseQuestion`, `MAX_CHOICES`).
- Cloud: `src/cloud/` and `supabase/migrations/`; tests `tests/db/isolation.dbtest.ts`.
- Tests: `tests/import.test.ts`, `tests/retrieval.test.ts`, `tests/catalog.test.ts`, `tests/shops.test.ts`, `tests/cloud-mapping.test.ts`, `e2e/billflow.spec.ts`.

## Rules carried forward

- Money in integer paise, quantities in integer milli-units; corrections are new records (reversals, movements, price history), never edits or deletes.
- Each shop's data is separate (local key per shop; RLS through `is_member()` in Supabase). The demo shop is never uploaded.
- Credentials only in `.env.local` (git- and docker-ignored). Database tests run in a rolled-back transaction; no test accounts are created through the hosted sign-up page.
- Nothing shown as working unless it works (photo and voice product listing are labelled "not available yet").
- Ask before committing or pushing (unless the owner says to).

## Open items for the owner

1. Supabase dashboard: turn off "Confirm email" if wanted (Authentication → Sign In / Providers → Email). This lets anyone sign up with an address they don't own.
2. Change the database password (it was pasted in chat) and update `SUPABASE_DB_PASSWORD` in `.env.local`.

## Known gaps

- GST is stored per product but not added to bills.
- Import rows are not stored in the database; the per-row report is a downloadable CSV.
- Ranking by how often a shop sells each product, and choosing by conversation context, are not built (Phases 5–6).
- The real email sign-up round trip is not covered by automated tests.
