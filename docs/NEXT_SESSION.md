# Where we are, and the next session

Updated 27 December 2026. Goal: a deployed version real shops can use.

## Done
- **Parser (Telugu, Hindi, English first).** Works offline and free. Number words, quarters and fractions, "do do kilo" for several items, pieces of goods sold by the dozen, refusals ("cheeni nahi chahiye"), replacements ("cheeni ki jagah gud") and goods asked for by use.
- **Gemini fallback (code only, not deployed).** Used only when the parser does not understand. Edge Function `supabase/functions/assist`, daily limits, key kept on the server. Off unless the app is built with `VITE_CLOUD_AI=1`.
- **Checks on 27 December:** 2,302 unit tests, 20 browser tests, 9 database tests on a throwaway Postgres, lint, types and build all pass.

| Set | Parser before | Parser now | Gemini fallback (run before the parser work) |
|---|---|---|---|
| Fresh sentences | 108 / 150 | 117 / 150 | 127 / 150 |
| Dev + test | 253 / 300 | 296 / 300 | 272 / 300 |
| Round 1 set | 250 / 285 | 259 / 285 | 252 / 285 |

No wrong product and no wrong amount in any run. These sets have been looked at during development, so they are not blind tests, and they are typed text, not real speech.

## Not done
1. **Deploy.** Apply migrations up to `0014_ai_usage.sql` to the real database (check first whether `0013_fix_tax_and_constraints.sql` is applied), set `GEMINI_API_KEY` as a Supabase function secret, deploy the `assist` function, build with `VITE_CLOUD_AI=1`, host the app over HTTPS, then test signed in on a phone.
2. **Real microphone test** in Telugu, Hindi and English. Every new batch of written sentences found a few silent mistakes that the benchmarks missed, so expect more.
3. **Rerun the Gemini benchmarks** with the new parser (paid, small).
4. **Docs still describe the older state:** BENCHMARK_RESULTS.md, LIMITATIONS.md, ai/SECURITY_AND_PRIVACY.md (what is sent to Gemini) and the README results.

## Known gaps
- Hindi "do" can be "give" or "two": "maggi do, paav kilo adrak" adds one Maggi.
- To confirm: goods sold by the dozen, counted without "dozen" ("6 ande"), are billed as pieces at the dozen rate ÷ 12.
- "చక్కెర కిలో ఉప్పు ఒకటి పాలు రెండు" said without pauses asks "sugar or salt?" instead of adding all three.
- Tamil, Marathi and Bengali got fewer new rules than the other three.

## Rules to keep
- Ask before pushing, deploying, touching the real database or making paid AI runs.
- Money first: ask rather than guess. 0 wrong products and 0 wrong amounts.
- Write a failing test first, in `tests/parser-coverage.test.ts`, with new sentences. Never tune on `r1eval` or the `fresh` set, and keep `cases.finale.json` for one final run.
- The Gemini key lives only in `.env.local` and in the function secrets. Never a `VITE_` name, never in chat.

## Useful commands
```bash
npm run check
```
```bash
LLM=none SPLIT=all LABEL=parser npm run test:live -- understanding
```
```bash
LLM=none LABEL=parser npm run test:live -- r1eval
```

## Prompt for the next session
```text
Read docs/NEXT_SESSION.md first. BillFlow's Telugu, Hindi and English parser and the Gemini
fallback code are on main. My goal now is a deployed version.

1. Check what is live: which migrations the real database has, whether the assist function is
   deployed, and where the app is hosted. Only read, change nothing.
2. Give me a short deploy plan with the exact steps I must do myself (secrets, accounts) and
   the expected cost. Wait for my yes before changing the database, deploying or any paid run.
3. After my yes, deploy step by step and test it signed in on a phone.
4. Then help me do a real microphone test in Telugu, Hindi and English. Turn every mistake into
   a failing test first, then fix it.

Keep the rules in that file. Use simple language and keep answers short.
```
