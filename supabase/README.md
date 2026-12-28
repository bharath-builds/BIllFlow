# Supabase Database & Migrations

BillFlow uses PostgreSQL (via Supabase) as an optional cloud backup and multi-device persistence layer. The browser app still runs fully offline using local storage when Supabase environment variables are absent.

## Migrations (`migrations/`)

Applied sequentially by `scripts/db-migrate.mjs`:

| Migration | Purpose |
|---|---|
| `0001_cloud_backup.sql` | Core tables (`shops`, `products`, `customers`, `bills`, `bill_items`, `payments`, `ledger_entries`), immutability triggers, initial RLS |
| `0002_fix_immutability_trigger.sql` | Fix PL/pgSQL branch short-circuiting inside `forbid_amount_change()` |
| `0003_accounts_and_shops.sql` | `profiles`, `shop_memberships`, `shop_preferences`, membership-based `is_member()` RLS, column-level update grants |
| `0004_tighten_grants.sql` | Defence-in-depth privilege revocations (`anon`, `delete`, `truncate`) |
| `0005_product_archive.sql` | Soft-delete `archived_at` column on `products` |
| `0006_catalogue_and_stock.sql` | Catalogue metadata, `product_import_jobs`, `product_price_history`, `inventory_movements` |
| `0007_learned_items.sql` | Per-shop learned aliases/nicknames/preferred units with append/soft-delete guard |
| `0008_upi_bills.sql` | Adds `'upi'` bill payment method |
| `0009_split_bills_and_corrections.sql` | Split-payment columns, `void_reason`, `correction_of`, customer `note`, immutability update |
| `0010_payment_method_and_refunds.sql` | Repayment method, `'refund'` ledger kind, `bill_items.rate_from` |
| `0011_shop_kinds_and_units.sql` | Adds `'medical'` shop category and `'metre'`, `'strip'`, `'pair'` units |
| `0012_diaspora_and_tax.sql` | Multi-currency/diaspora shop fields and optional tax columns |
| `0013_fix_tax_and_constraints.sql` | Tax-aware `bills_total_check`, tax bounds, `bill_items` tax immutability, revoke `shops.is_demo` update, unique `(shop_id, number)` |
| `0014_ai_usage.sql` | Daily hosted AI call counters (`ai_usage`) and `take_ai_call()` RPC |

## Edge Functions (`functions/`)

- `functions/assist/index.ts` — optional hosted Gemini fallback (`VITE_CLOUD_AI=1`), rate-limited via `take_ai_call()`, with optional `ALLOWED_ORIGINS` allowlist, strict body-size caps, and `X-Request-Id` privacy-safe error logging.

## Commands

```bash
# Apply pending migrations (uses .env.local or environment variables)
npm run db:migrate

# Run tenant isolation & constraint tests inside a rolled-back transaction
npm run test:db
```

## Rules

- Never edit an already-applied migration (`db-migrate.mjs` verifies SHA-256 checksums and fails on drift). Always add a new numbered file.
- For local Postgres/CI without Supabase, bootstrap minimal auth stubs first with [`scripts/ci-bootstrap.sql`](../scripts/ci-bootstrap.sql).
