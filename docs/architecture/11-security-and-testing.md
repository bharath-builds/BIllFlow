# 11 — Security and Testing

## Part A — Security

### A1. Threat model (short)

| Asset | Threat | Control |
|---|---|---|
| Shop books | Cross-tenant read/write | Membership check + RLS + composite FKs (doc 07 §4) |
| Books | Insider (staff) manipulation | Roles; reversals need manager; full audit with actor/device |
| Books | Buggy/tampered client | Server re-executes commands via core engine; never trusts client totals |
| Customer PII (names, phones) | Leak | TLS, encryption at rest (managed Postgres), minimal fields, no PII in logs/metrics |
| Voice audio | Retention / misuse | Push-to-talk, streamed only while speaking, never stored; transcripts 30-day retention |
| Provider API keys | Exposure | Keys only on server; client calls proxy; per-shop quotas |
| Accounts | OTP abuse, takeover | Rate limits, OTP 6 digits/5 min/3 attempts, device registry, refresh rotation + reuse detection |
| Availability | Abuse of proxy / sync | Rate limits, payload size caps, request timeouts |
| Assistant | Prompt injection via customer/product names into LLM | LLM output is only a proposal validated against schema + numeric grounding; names passed as data fields; LLM has no tools that write without confirmation |

### A2. Authentication and authorization
- Phone OTP (provider interface: `console` for dev/demo, MSG91/Twilio/Firebase in prod).
- Access JWT 15 min (claims: `sub`, `shops` list is **not** trusted — membership checked per request from DB/cache), refresh token 30 days rotating, stored hashed server-side.
- Role matrix in doc 09 §2; enforced in application services (both client and server) and re-checked server-side on push.
- Local app lock (P1): optional 4-digit PIN / device biometrics via WebAuthn to open the app on shared phones.

### A3. API security
- HTTPS only, HSTS; CORS restricted to app origin; JSON body ≤ 1 MB (sync ≤ 5 MB); zod validation on every route; parameterised queries only (Drizzle).
- Security headers added to nginx: `Content-Security-Policy` (default-src 'self'; connect-src 'self' + provider proxy; media-src 'self' blob:; no inline script), keep existing `Permissions-Policy: microphone=(self)`, `X-Content-Type-Options`, `Referrer-Policy`. **CSP is missing today.**
- Rate limiting as in doc 09 §4 (fastify-rate-limit, Postgres or in-memory store for single instance).

### A4. Audit
- Every command writes `audit_logs` (actor, device, source voice/text/manual, action, entity, before/after diff, command id) in the same transaction.
- Audit is append-only (DB grants), monthly partitions, retained 8 years (Indian books-of-accounts norm; confirm with counsel).
- Owner-visible "Activity log" screen (P1) filtered by staff and action.

### A5. Privacy (DPDP Act 2023 orientation)
- Shop owner is the data fiduciary for their customers' data; ThinkFwd is processor. Terms + privacy notice at onboarding.
- Export and delete-account flows for owners (delete = anonymise customers + retain financial aggregates required by law).
- Disclose that browser STT may send audio to the browser vendor (already disclosed in README; move into Settings → Voice).

### A6. Observability
- Server: pino JSON logs (`request_id`, `shop_id`, `command_id`, latency, outcome), Prometheus-compatible metrics endpoint, error tracking (Sentry/GlitchTip self-hosted optional; off by default in demo).
- Client: in-app ring buffer + opt-in error reporting; no transcripts or names in telemetry.
- Alerts: sync rejection rate > 1%, cache repair events > 0, p95 push latency > 2 s, OTP failures spike.

## Part B — Testing strategy

### B1. Pyramid

| Level | Tooling | Scope | Gate |
|---|---|---|---|
| Domain unit | Vitest | Every rule in doc 05 (rounding, tenders, ledger, costing, reversals, returns, discount allocation) | Every PR |
| Property-based | fast-check | Invariants: Σ items − discount = total = Σ tenders; balance = Σ entries; stock = Σ movements; reverse(x) then balances = before; idempotent replay | Every PR |
| Engine/service | Vitest + fake-indexeddb | Command → rows; atomicity (inject failure mid-txn → nothing written); idempotency | Every PR |
| Parser/NLU | Vitest + golden corpus | Existing 160 tests + recorded utterances → expected tool calls, per language | Every PR |
| Assistant dialog | Vitest | State machine transitions, snapshot invalidation, cancellation, follow-ups | Every PR |
| Migration | Vitest | `legacyToV2` round-trip on seed + randomised legacy data | Every PR |
| API integration | Vitest + Testcontainers Postgres | Auth, RLS isolation (shop A cannot read B), push/pull, conflict rules, rate limits | Every PR (P1+) |
| Sync simulation | Vitest | Two simulated devices, random offline interleavings, then converge; assert identical balances/stock | Nightly |
| E2E | Playwright | Existing journeys + onboarding real shop, credit, repayment, split, return, offline mode (context.setOffline) | Every PR |
| Accessibility | axe-core in Playwright | AA on all screens | Every PR |
| Performance | Playwright trace on throttled Moto-G profile | Cold start < 3 s, voice→result < 1.5 s (deterministic) | Weekly |
| Field validation | Pilot shops | Recorded utterance accuracy, task success, incidents | P2 |

### B2. Non-negotiable test cases (financial)

1. Brief acceptance values remain exact: ₹665 → ₹620 → ₹680 → ₹670; Ramesh ₹250 → ₹920 → ₹720; sales ₹670; collections ₹200.
2. Credit sale + repayment + cancel sale ⇒ balance = previous balance − repayment, and revenue excludes the cancelled sale.
3. Partial payment 400 cash + 270 credit ⇒ revenue 670, cash collected 400, credit given 270.
4. Repayment never changes revenue.
5. Double `confirmSale` with same command id ⇒ one sale.
6. Return of 1 of 2 kg at original price after a later price change ⇒ refund at original price.
7. Purchase → sale → avg cost and gross profit correct to the paisa.
8. Kill between rows (simulated) ⇒ no partial sale.
9. Reversal twice ⇒ second rejected.
10. Shop A token cannot read or push to shop B (API + RLS).

### B3. Quality gates
`npm run check` (lint, typecheck, unit, build) + e2e must pass; coverage thresholds on `core/` ≥ 95% lines/branches; golden corpus accuracy must not drop vs main.
