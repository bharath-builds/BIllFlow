# Understanding benchmark: results

Every number here comes from a saved file in `services/voice/bench/`, named in each table.

## Latest results (13 Dec 2026)

Local AI: Qwen3 4B with BGE-M3 semantic search, through Ollama. "AI off" uses the parser and BGE-M3 search only.

| Set | Cases | Mode | Correct | Partial | Clarify | Declined | Wrong | File |
|---|---|---|---|---|---|---|---|---|
| Development | 300 | AI off | 253 | 3 | 28 | 16 | **0** | `understanding-all-off.json` |
| Development | 300 | AI on | 265 | 3 | 22 | 10 | **0** | `understanding-all-on.json` |
| Fresh | 150 | AI off | 108 | 0 | 27 | 15 | **0** | `understanding-fresh-off.json` |
| Fresh | 150 | AI on | 115 | 0 | 26 | 9 | **0** | `understanding-fresh-on.json` |
| Multi-turn conversations | 58 | AI off | 54 | 1 | 1 | 2 | **0** | `understanding-convo-off.json` |
| Multi-turn conversations | 58 | AI on | 54 | 1 | 1 | 2 | **0** | `understanding-convo-on.json` |
| Round 1 evaluation (inspected) | 285 | AI off | 250 | 0 | 26 | 9 | **0** | `r1eval-off3.json` |
| Round 1 evaluation (inspected) | 285 | AI on | 251 | 0 | 25 | 9 | **0** | `r1eval-on3.json` |

The 285-case set (`tests/fixtures/r1eval`) was written as a blind set, then inspected while fixing failures, so it is no longer an independent measure. The sections below are the earlier runs of 7 Dec 2026, kept for the record (see `docs/hackathon/FIX_NOTES.md`).

## What is measured

A test sentence is typed into the same pipeline the microphone feeds (normaliser → parser → optional local AI → executor), against a 60-product shop (`tests/fixtures/understanding/shop.ts`). The result is compared with the expected bill change. Each sentence gets exactly one verdict:

| Verdict | Meaning |
|---|---|
| **correct** | Exactly the expected products, quantities and money |
| **partial** | Some of the expected lines, nothing wrong |
| **clarify** | The app asked a question instead of guessing (safe) |
| **declined** | The app said it did not understand and changed nothing (safe) |
| **wrong** | A wrong product or wrong money was added (**unsafe**) |

**What this is not:** real-world accuracy. The sentences are text written by us, in six languages, not recordings of shopkeepers. Speech recognition errors are not included. See `docs/REAL_WORLD_TEST_PROTOCOL.md` for what still needs people.

Run it yourself (parser only, about 10 s):

```bash
SPLIT=all LLM=none npm run test:live -- understanding
```

## Results: parser only (no AI model), after the fixes

| Set | Sentences | Correct | Partial | Clarify | Declined | Wrong | Wrong product | Wrong money | File |
|---|---|---|---|---|---|---|---|---|---|
| dev + test | 300 | 242 (80.7%) | 7 | 29 | 22 | **0** | 0 | 0 | `understanding-all-run.json` |
| fresh (held out) | 150 | 102 (68.0%) | 2 | 33 | 12 | **1** | 1 | 0 | `understanding-fresh-run.json` |
| conversation (new, dev) | 58 | 54 (93.1%) | 1 | 1 | 2 | **0** | 0 | 0 | `understanding-convo-run.json` |

Latency without the model: p50 11 ms, p90 14 ms per sentence (dev + test run, including executor and checks).

### Regression check

- **dev + test:** identical to the pre-fix baseline (242 / 7 / 29 / 22 / 0).
- **fresh:** re-run at commit `1e08dec` in a clean worktree: **identical, sentence for sentence** (102 / 2 / 33 / 12 / 1). The fixes changed no held-out verdict.
- **The one wrong fresh case:** `en-f06` "the brown sweetener instead of sugar" (expected jaggery) adds sugar. It was wrong before the fixes too, and is left as is so the held-out set is not tuned to.
- **conversation:** this set was written alongside the fixes, so it is a development set, not evidence of generalisation. The pre-fix harness can't score it (the new intents don't exist there), so there is no before/after.

### By language, fresh set (parser only)

| | hi | en | te | ta | mr | bn |
|---|---|---|---|---|---|---|
| Correct of 25 | 15 | 18 | 20 | 16 | 16 | 17 |
| Wrong | 0 | 1 | 0 | 0 | 0 | 0 |

### Conversation set: the four not correct

| Case | Sentence | Verdict | Why |
|---|---|---|---|
| hi-c04 | "ek kilo cheeni aur dhai sau ka tel" | partial | The test shop has three oils, so "tel" asks which one |
| hi-c18 | "aadha kilo" | declined | No product said and no earlier line to apply it to |
| hi-c20 | "₹40 ki mirchi" | declined | "mirchi" alone matches no product in the test shop |
| en-c02 | "rice for 120" | clarify | The test shop has several rices; asks which |

## With the local AI (qwen3:4b + bge-m3): last measured 5–6 Dec

These were **not** re-run after today's fixes. Today's parser-only numbers are unchanged on dev + test, and the model only sees sentences the parser could not settle.

| Set | Correct | Partial | Clarify | Declined | Wrong | Model p50 / p90 | File |
|---|---|---|---|---|---|---|---|
| dev (150) | 130 (86.7%) | 2 | 14 | 4 | **0** | 1.25 s / 1.65 s | `understanding-dev-audit.json` |
| test (150) | 132 (88.0%) | 5 | 6 | 7 | **0** | 2.27 s / 3.34 s | `understanding-test-s12-hybrid.json` |

The model is consulted on about 1 sentence in 7 (22–23 of 150). Everything else is parser-only, under 15 ms.

## Was BGE-M3 worth adding for intents?

**No, for intent detection; yes, for product search.** On the same dev set:

| Setup | Correct | Wrong | File |
|---|---|---|---|
| Parser alone (then) | 66 | 10 | `understanding-dev-baseline-parser.json` |
| + BGE-M3 semantic retrieval as an intent step | 70 | **11** | `understanding-dev-s1-semantic.json` |
| Parser now | 122 | 0 | `understanding-dev-s13-parser.json` |
| Parser now + qwen3 + BGE-M3 product search | 131 | 0 | `understanding-dev-s12-hybrid.json` |

Intent retrieval added one more wrong answer. For a money app that is the wrong trade, so it was not adopted.

## Locked finale set

`tests/fixtures/understanding/cases.finale.json` (108 sentences) was written on 5 Dec, before the later fixes. **It has not been run, opened for tuning, or changed.** It is meant to be run once, at the final evaluation:

```bash
SPLIT=finale LLM=none npm run test:live -- understanding
```
