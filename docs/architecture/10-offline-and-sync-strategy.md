# 10 — Offline and Sync Strategy

## 1. Goals

1. Every counter operation (billing, credit, repayment, return, expense, purchase, stock adjustment, reports for recent days) works with **no network**.
2. No data loss on browser crash, app kill, or device swap (once synced).
3. No duplicate transactions from retries.
4. Balances and stock are **never synced as numbers**; they are recomputed from synced records, so they cannot diverge permanently.

## 2. Why this is tractable

The financial model (doc 05/07) is **append-only**: sales, payments, ledger entries, movements and expenses are inserted, never edited, and corrections are new rows. Two devices inserting different rows never conflict. Conflicts are limited to **mutable reference data** (products, customers, preferences) and to **business-rule races** (two devices cancelling the same sale).

## 3. Client storage

IndexedDB via Dexie, one database per shop (`billflow:<shopId>`):

| Store | Content |
|---|---|
| business tables | Mirror of doc 07 tables for this shop |
| `sale_drafts` | Open/parked drafts + undo stacks (local only, never synced) |
| `pending_actions` | Open confirmations (local; also logged server-side when resolved) |
| `sync_outbox` | Commands not yet acknowledged by the server, in order |
| `command_log` | Executed command ids + results (idempotency) |
| `meta` | `schemaVersion`, `deviceId`, `saleSeries`, `nextSaleSeq`, `pullCursor`, `lastSyncAt` |

Each command executes in **one Dexie transaction** covering the affected tables + `command_log` + `sync_outbox` + `audit_logs`. `navigator.storage.persist()` is requested on first run to reduce eviction risk; quota is checked on start and when usage > 80% the user is warned.

## 4. Sync protocol

```mermaid
sequenceDiagram
  participant UI
  participant Eng as Local engine
  participant IDB as IndexedDB
  participant SW as Sync worker
  participant API as Server /sync
  participant PG as Postgres
  UI->>Eng: execute(command)
  Eng->>IDB: txn: rows + command_log + outbox
  Eng-->>UI: result (instant)
  Note over SW: triggers: online event, app foreground,<br/>every 30 s while online, after each commit (debounced 2 s)
  SW->>IDB: read outbox (oldest first, ≤200)
  SW->>API: POST /sync/push {commands}
  API->>PG: for each: idempotency check → re-execute via core engine in txn
  PG-->>API: applied | duplicate | rejected(code)
  API-->>SW: per-command results
  SW->>IDB: remove acknowledged; mark rejected (keep + surface)
  SW->>API: GET /sync/pull?since=cursor
  API->>PG: sync_records where seq > cursor (shop scoped)
  API-->>SW: changes + nextSeq
  SW->>IDB: txn: upsert rows (by id, row_version), advance cursor
  SW->>Eng: rebuild affected caches (balances, stock)
  Eng-->>UI: change events → re-render
```

Details:
- **Push is command-based**, not row-based: the server re-runs domain validation, so a tampered or buggy client cannot write inconsistent books.
- **Ordering**: commands are pushed in local order; a command depending on an earlier rejected one (e.g., repayment on a customer whose creation was rejected) is held and surfaced.
- **Pull** returns rows by server sequence; the client upserts by `id`. Its own rows come back too (harmless, idempotent) and carry server-assigned fields.
- **Bootstrap** of a new device uses `/snapshot` then pull.
- **Backoff**: 2 s → 4 s → … → 5 min cap with jitter; manual "Sync now" in Settings.

## 5. Conflict resolution

| Data | Conflict type | Rule |
|---|---|---|
| Sales, payments, ledger entries, movements, expenses, purchases | None (distinct ids, insert-only) | Union |
| Sale number | Impossible (per-device series) | — |
| Reversal of the same record on two devices | Unique `reverses_id` | First applied wins; second command **rejected** `ALREADY_REVERSED`; its local reversal rows are rolled back on pull and the user is notified |
| Repayment pushes balance below zero after merge (two devices took the same payment) | Business-rule race | Server applies both (money was received twice or it's a mistake); flags `DUPLICATE_SUSPECTED` on the shop's review list; balance shows as advance. Never silently drops money records. |
| Product fields (name, unit, aliases, threshold) | Concurrent edit | Per-field last-writer-wins by `updated_at` with `row_version` check; unit change on a product with movements is rejected (create new product instead) |
| Product price | Concurrent change | Both rows kept in `product_prices`; effective ranges resolved by `effective_from`; latest wins as current |
| Customer fields | Concurrent edit | Per-field LWW; phone change audited |
| Duplicate customers created offline | Semantic duplicate | Never auto-merge. Suggest merge (same phone or same phonetic name). Merge = owner command that re-points future entries and writes a `merge` audit; past ledger rows keep their customer id with a `merged_into` pointer |
| Preferences | Concurrent edit | LWW per key |
| Stock negative after merge | Real-world race | Allowed; flagged for count |

## 6. Duplicate prevention

- `command_id` (UUIDv7) generated once at user intent; persisted with the outbox entry; retried as-is → server returns `duplicate` with the original result.
- Sale id = draft id → `unique(shop_id, id)`.
- Server `command_log` retained ≥ 90 days (longer than any realistic offline period). Commands older than that are still accepted if their entity ids are unseen.

## 7. Failure handling

| Failure | Behaviour |
|---|---|
| Push rejected (validation) | Outbox entry marked `rejected`, local effect rolled back via a compensating local transaction from pulled truth, user sees "1 entry needs attention" with reason |
| Server 5xx / timeout | Retry with backoff; nothing changes locally |
| Auth expired offline | Keep working; sync resumes after re-login; outbox preserved across logins for the same user/shop |
| Device lost | Data safe up to last sync; owner revokes device (`devices.revoked_at`); pushes from revoked devices rejected |
| IndexedDB unavailable (private mode) | In-memory store + persistent red banner "Not saving on this device" (today it silently falls back) |
| Clock skew | `business_date` computed at commit from device clock; server stores both `client_created_at` and `received_at`; skew > 10 min flagged |

## 8. Migration from prototype localStorage

1. On first launch of the new version, if `localStorage['billflow:data']` exists and no Dexie DB exists:
2. Validate with the existing `isValidData`.
3. Ask once: "Is this your real shop data or the demo?" (Detect untouched seed: only seed ids + `demoMode` → default to *demo*).
4. Run `legacyToV2` (doc 07 §8) in one Dexie transaction; mark the shop `is_demo` accordingly.
5. Verify: balances and today's summary equal pre-migration values; on mismatch abort and keep legacy data untouched.
6. Keep the legacy key for 30 days as backup (renamed `billflow:legacy:<ts>`); offer JSON export.

## 9. Local-only mode

Without the API, the outbox simply accumulates (bounded to the last 5,000 commands, older ones compacted since rows already hold the data) and Settings shows "Backup off — export regularly". Connecting to an account later pushes the whole history once via `/snapshot` upload (P1).
