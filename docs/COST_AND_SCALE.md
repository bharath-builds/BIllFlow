# Running cost and how BillFlow scales

Written 7 Dec 2026. Only measured or documented figures are given. Where we have not measured something, this says so instead of estimating.

## What the finale demo costs to run: ₹0

| Piece | Where it runs | Cost |
|---|---|---|
| App (React, built with Vite) | The browser | Free (MIT and other open licences, see `docs/LICENSES.md`) |
| Bills, udhaar, catalogue | The browser's own storage, on the device | Free |
| Parser and money logic | The browser, under 15 ms a sentence (benchmark p90) | Free |
| Local AI: qwen3:4b + bge-m3 (Ollama) | The laptop | Free. Disk: 3,034 MB + 657 MB (`understanding-dev-audit.json`) |
| Speech: IndicConformer, Whisper | The laptop | Free |
| Natural voices: Kokoro, OmniVoice | The laptop | Free. OmniVoice is **non-commercial**: demo only |
| Cloud backup (optional) | Supabase free tier | Free. A free project **pauses after 7 days with no activity** |

No paid API is called. No key is needed to run the app (`npm run dev`, no `.env.local`).

Demo hardware: a MacBook Air (Apple M5, 16 GB). Older Macs have not been measured.

## Where the cost lives as shops are added

**The core does not grow with the number of shops.** Billing, udhaar, reports and the parser all run on the shopkeeper's own device. A thousand shops means a thousand phones doing their own maths, not a bigger server.

| Layer | Per-shop cost | Grows with | Measured? |
|---|---|---|---|
| App, parser, money, offline billing | None (static files + the shop's own phone) | Nothing | Yes: runs fully offline (Playwright offline test) |
| Cloud backup | Database rows and storage | Bills per shop | Rows only. No load test has been run |
| Browser speech (Chrome) | None to us; Chrome sends audio to Google's service | — | Works; needs internet |
| Local AI and natural voices | A computer at the shop, or a server we would run | Concurrent voice turns | **Single-user only.** Model p50 1.25 s on the M5 Mac. Never tested with several shops at once |

## Honest gaps

- **No multi-user load test.** We don't know how many concurrent shops one AI/voice server can serve. Until that is measured, the scalable product is the **basic mode**: browser speech + device voice + parser. That handles every money line and runs on any Android phone with Chrome.
- **No hosting bill has been worked out.** Deployment was out of scope for the finale (the demo is local).
- **Phone mic off the laptop needs HTTPS.** The laptop demo is unaffected (`localhost` counts as secure).
- **OmniVoice must be swapped before any paid use.** The commercial path is Kokoro (hi, en) + Indic Parler-TTS (te, ta, mr, bn), both Apache-2.0, already wired in (`docs/LICENSES.md`).

## Design choices that keep cost low

1. **The parser goes first, the model only when needed.** About 1 sentence in 7 reaches the AI in the benchmark (22–23 of 150); the rest cost microseconds.
2. **The AI never does arithmetic.** Totals are integer paise in deterministic code, so a smaller model is enough. The model only proposes; the executor checks.
3. **Offline-first storage.** The cloud is a backup, not the system of record, so a slow or absent network costs nothing at the counter.
4. **Health checks are cached** (30 s when up), so a voice turn doesn't wait on a network probe.
