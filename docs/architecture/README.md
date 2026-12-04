# BillFlow Architecture

Redesign from the HackOS prototype to a production-oriented product. **Review these before implementation starts.**

| Doc | Contents |
|---|---|
| [01 Current system audit](01-current-system-audit.md) | What exists, traced end to end; gaps; existing architecture diagram |
| [02 Product vision and scope](02-product-vision-and-scope.md) | Users, principles, scope, metrics, risks |
| [03 User journeys](03-user-journeys.md) | Complete journey, onboarding, returning user, failure journeys |
| [04 Product workflows](04-product-workflows.md) | Seven modules; sixteen business workflows; billing lifecycle, credit sale, repayment diagrams |
| [05 Business logic](05-business-logic.md) | Arithmetic, invariants, transaction engine sequence, financial definitions, confirmations, reversals |
| [06 System architecture](06-system-architecture.md) | Proposed architecture, layer boundaries, code mapping, tech evaluation |
| [07 Database design](07-database-design.md) | Normalised schema, ERD, isolation, numbering, migration |
| [08 Assistant architecture](08-assistant-architecture.md) | Voice pipeline, state machine, context, NLU/STT/TTS providers |
| [09 API and tool contracts](09-api-and-tool-contracts.md) | Tool schemas, auth rules, error codes, HTTP API |
| [10 Offline and sync](10-offline-and-sync-strategy.md) | Local DB, sync protocol, conflicts, prototype migration |
| [11 Security and testing](11-security-and-testing.md) | Threat model, auth, audit, privacy, test strategy |
| [12 Implementation roadmap](12-implementation-roadmap.md) | P0/P1/P2 tasks, order, risks, open decisions |

Legend: **[EXISTS]** works today · **[PARTIAL]** · **[SIMULATED]** demo-only · **[MISSING]** · **[PROPOSED]**.
