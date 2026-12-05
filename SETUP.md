# Run BillFlow exactly like the finale demo

This guide gets you the same app, AI and voices as the demo laptop. Steps 1–2
alone give you a working app; steps 3–4 add the AI and the natural voices.

## What you need

- A Mac with Apple silicon (M1 or newer), 16 GB memory. About 10 GB free disk.
- Chrome.
- Homebrew (https://brew.sh).

Install the tools once:

```bash
brew install node uv ollama git
```

Versions on the demo laptop: Node 24.18, npm 11.16, uv 0.13.9, Python 3.11
(uv downloads it for you).

## 1. Clone

```bash
git clone -b architecture-redesign https://github.com/bharath-builds/BIllFlow.git
```

```bash
cd BIllFlow
```

## 2. Run the app

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173 in Chrome.

No `.env.local` is needed. Without it there's no cloud sync; everything is
kept in the browser, which is how the demo runs. Typing commands already works
now. The AI and voices below are optional.

## 3. Local AI (Ollama)

In a second terminal, leave this running:

```bash
ollama serve
```

In a third terminal, download the two models once (about 3.7 GB):

```bash
ollama pull qwen3:4b
```

```bash
ollama pull bge-m3
```

## 4. Natural voices

Set up the voice environment once. It uses the exact package versions from the
demo laptop (`requirements-demo.txt`):

```bash
cd services/voice
```

```bash
uv venv -p 3.11 .venv-internal
```

```bash
VIRTUAL_ENV=.venv-internal uv pip install -r requirements-demo.txt
```

Start it, and leave it running:

```bash
BILLFLOW_DEMO_VOICES=1 BILLFLOW_IDLE_UNLOAD_S=0 .venv-internal/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765
```

The first start downloads the voice models (Kokoro, and OmniVoice at about
3 GB), so give it a few minutes. Check it in another terminal:

```bash
curl http://127.0.0.1:8765/health
```

It should show `"ok":true` and `"demo":true`.

- Hindi and English use Kokoro.
- Telugu, Tamil, Marathi and Bengali use OmniVoice, cloned from the reference
  clips in `services/voice/voices/omnivoice/`.
  - OmniVoice is CC BY-NC 4.0: demo use only, with credit.
  - `BILLFLOW_DEMO_VOICES=1` turns it on.

## 5. Switch them on in the app

In the app go to **Settings → Local AI (optional, this computer only)**:

1. Turn on **Language model for unclear sentences**.
   - Address: `http://localhost:11434`
   - Model: `qwen3:4b`
   - Semantic search turns on by itself, because `bge-m3` is pulled.
2. Turn on **Natural voice on this computer**.
   - Address: `http://127.0.0.1:8765`
3. Wait about 40 seconds while the app warms all six voices. Settings shows
   each language as ready.

## 6. Check it's the same as the demo

From the repo root:

```bash
npm test
```

Expect all 463 tests to pass. Then run the finale journey, which checks the
₹466 credit, ₹100 paid and ₹366 due in Hindi, English and Telugu:

```bash
npx vitest run tests/e2e-workflow.test.ts
```

With Ollama running, check the AI lines against the real model:

```bash
npx vitest run --config vitest.live.config.ts tests/live/demo-rehearsal.livetest.ts
```

Then follow the script in `docs/FINALE_DEMO.md`. Scene 1 imports
`public/demo/medical-store.csv`.

## Things that will differ

- **Data:** you start with the fresh demo shop. Bills, customers and words the
  shop has learned live in each browser's own storage, so they are not copied
  over. Settings → Reset demo data starts clean any time.
- **Speed:** the demo timings (voice under 1 s, AI about 2 s) are from a
  MacBook Air M5. Older Macs are slower, mostly for the AI and the OmniVoice
  languages.
- **Windows or Linux:** the app, tests and Ollama work. The voice service is
  only set up and tested on Apple silicon; without it the app uses the
  browser's own voice.

## If something goes wrong

| Problem | Fix |
|---|---|
| Port 5173 is busy | `npm run dev -- --port 5174`, then open that port. |
| Settings says the model isn't reachable | Check `ollama serve` is running and `ollama list` shows both models. |
| Telugu/Tamil/Marathi/Bengali use the device voice | The voice service was started without `BILLFLOW_DEMO_VOICES=1`. Restart it with the command in step 4. |
| First Telugu reply is slow | The voices were still warming. Wait for Settings to show ready. |
| Voice install fails on `torch` | Make sure the venv is Python 3.11: `.venv-internal/bin/python --version`. |
