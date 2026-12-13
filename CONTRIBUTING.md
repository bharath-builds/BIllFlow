# Contributing

## Set up
```bash
npm install
npm run dev
```
Node 20.19 or newer. The optional local AI and voice services are described in [SETUP.md](SETUP.md).

## Before opening a pull request
```bash
npm run check      # lint, types, unit tests, build (the same steps CI runs)
npm run test:e2e   # browser tests through the real UI
```

## Rules the code keeps
- **Money is integer paise; quantities are integer milli-units.** No floating-point amounts in the domain code.
- **The ledger is append-only.** A saved bill or payment is corrected by a reversal entry, never edited or deleted.
- **The local AI proposes, the code decides.** Every AI proposal is validated against the shop's own products and customers, and against the numbers actually spoken, before the executor runs it.
- **Every fix comes with a regression test**, in the language and phrasing that failed.
- **Never tune on the evaluation sets.** `tests/fixtures/r1eval` and the locked finale set are for measurement only.

## Where things live
See the repository map in the [README](README.md#repository-map).
