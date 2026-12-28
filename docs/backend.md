# Backend Architecture Map

BillFlow uses a **local-first, client-authoritative** backend design: the browser holds the working ledger offline, Supabase/Postgres backs it up with Row Level Security (RLS), and optional local Python/Ollama sidecars handle speech and fallback LLM inference.

## Directory Layout

| Path | Responsibility |
|---|---|
| `src/storage/persistence.ts` | Local persistence (`localStorage` snapshot, schema migrations, backup export/import) |
| `src/cloud/client.ts` | Supabase client initialization with `AbortSignal.timeout` fetch wrapper |
| `src/cloud/mapping.ts` | Pure mappers between local `AppData` and Postgres rows (`toRows` / `fromRows`) |
| `src/cloud/ai.ts` | Optional hosted AI fallback client (`VITE_CLOUD_AI=1`, pauses on failures) |
| `src/cloud/sync.ts` | Auth lifecycle, shop creation, debounced backup with exponential backoff, deterministic paginated restore |
| `supabase/functions/assist/` | Hosted Gemini fallback Edge Function with rate limits, body caps, CORS allowlist, and `X-Request-Id` logging |
| `supabase/migrations/` | Sequential PostgreSQL schema, RLS policies, grants, and immutability triggers (`0001`–`0014`) |
| `scripts/db-migrate.mjs` | Cross-platform migration runner with TLS verification, `pg_advisory_lock`, and SHA-256 checksums |
| `scripts/ci-bootstrap.sql` | Minimal Supabase Auth stubs for plain Postgres CI containers |
| `services/voice/server.py` | Thin FastAPI HTTP entrypoint for local TTS/STT (`127.0.0.1:8765`) |
| `services/voice/config.py` | Voice service paths, constants, env flags, and `Voice` metadata |
| `services/voice/engines/` | Engine wrappers: `tts.py` (Kokoro, OmniVoice, Indic Parler-TTS) and `stt.py` (IndicConformer) |
| `services/voice/scripts/bench/` | Speech and latency benchmark scripts |
| `services/voice/scripts/tools/` | Sample generation, voice freezing, reference trimming, and whisper check tools |
| `services/train/` | Optional LoRA evaluation/training utilities |
| `tests/db/isolation.dbtest.ts` | Tenant isolation, RLS, immutability, and constraint tests |

## Deployment & CI

- **Frontend container:** `Dockerfile` (multi-stage Node build → Nginx runtime) + `nginx.conf` (`/healthz`, immutable `/assets/`, uncached `/sw.js`).
- **CI (`.github/workflows/ci.yml`):**
  1. `check` job: `eslint`, `tsc -b --noEmit`, `vitest run`, `vite build`.
  2. `db` job: `postgres:16` service container → `scripts/ci-bootstrap.sql` → `npm run db:migrate` (twice for idempotency) → `npm run test:db`.

## Running Locally

```bash
# App only (fully offline, no backend required)
npm run dev

# Optional local voice service (from services/voice/)
.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765

# Database migrations & RLS tests (requires VITE_SUPABASE_URL + SUPABASE_DB_PASSWORD)
npm run db:migrate
npm run test:db
```
