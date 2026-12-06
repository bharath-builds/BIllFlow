# 14 · Intelligence and voice engine: audit and proposed architecture

Status: **proposal, awaiting approval.** Nothing in this document is built yet except where it says "exists today". Last updated 4 Dec 2026, branch `architecture-redesign`.

Scope: make the existing BillFlow app understand, remember, act and speak naturally. No new business modules. No paid APIs. Machine: MacBook (Apple M5, **16 GB**, 142 GB free disk).

---

## 1. Audit: what exists today

| Pipeline stage (brief §3) | Exists today | Where | Gap |
|---|---|---|---|
| Microphone, permission | Yes | `src/voice/recognition.ts` (`requestMicPermission`), `src/voice/whisper.ts` | — |
| Noise suppression, echo cancellation | Browser built-ins only (`echoCancellation`, `noiseSuppression` on `getUserMedia`) | `whisper.ts:145` | No AGC flag; nothing measured |
| Voice activity detection | Crude: RMS > 0.02 and fixed silence timeout | `whisper.ts` tick loop | No real VAD (Silero), no speech-start event, no barge-in |
| Speech-to-text | whisper.cpp server (opt-in) with shop vocabulary prompt; browser recognition fallback within 1.5 s | `whisper.ts`, `state/voiceController.ts` | Per-utterance only; no streaming; no per-number confidence |
| Normalisation | Number words → numbers in 6 languages, units, fractions ("dedh", "sava") | `voice/normalizer.ts`, `voice/numbers.ts`, `voice/languages/*` | Code-mixed numbers partly covered; no "fifteen vs fifty" uncertainty check |
| Intent routing | Deterministic parser first; Ollama only when the parser returns UNKNOWN and nothing is pending | `voice/parser.ts`, `assistant/assist.ts` | Router is binary (parser or LLM); no confidence-based routing, no clarification route |
| Context retrieval | Product search (L1–L3 + learned names), customer search, balances, stock | `assistant/tools.ts`, `voice/matcher.ts`, `domain/learning.ts` | No "recently mentioned" items; LLM sees only 6 raw turns |
| LLM reasoning | `OllamaProvider` (qwen2.5:3b default), JSON mode, temperature 0 | `assistant/llm.ts` | **One action per turn**; no multi-step plan; no edits/discounts; no streaming |
| Tool calling and validation | `validateProposal`: ids must come from the retrieved lists; every number must be in the sentence | `assistant/assist.ts` | Hand-written validation (no schemas); read-only tools only; writes go via `executeCommand` |
| Business validation and execution | Executor with confirmations (`PendingAction`: credit, payment, uncertain items, customer, learn, reverse, product creation) | `state/executor.ts` | Solid. Reused as-is. |
| Response generation | Per-language template messages from the executor result | `voice/languages/*.ts` `messages` | Replies are correct but stiff; Hindi is Hinglish text re-spelt for TTS |
| Text-to-speech | Browser `speechSynthesis` with the device's voices | `voice/synthesis.ts`, `voice/speechText.ts` | Quality depends on the device; no neural voice; numbers are spoken as digits by the device voice |
| Playback, turn-taking | The mic is closed while the app speaks (so it never hears itself) | `voiceController.ts` | No barge-in, no audio queue, no request ids/cancellation tokens |
| Memory | Working: `ConversationContext` (pending + last customer) + draft bill. Persistent: learned names/nicknames/units with a review/delete screen | `types`, `domain/learning.ts`, `AssistantKnowledge.tsx` | No session memory/summary; "it/that/same" not resolved; no preferred voice |
| Benchmarks | Typed retrieval (300 utterances), synthetic speech (4 langs × 10), LLM on 10 hard sentences | `tests/`, `tests/live/` | < 100 commands; synthetic voices only; no latency breakdown, no p95 |

**The good foundation to keep.** The executor already moves money only through confirmations. The tools take no shop id, so the open shop is the authorisation boundary. The LLM can only propose, and numbers must have been said. Learned memory is explicit, reviewable and deletable. None of this gets rewritten.

## 2. Local resources found (no download needed)

| Resource | Status | Use |
|---|---|---|
| Ollama + `qwen2.5:3b` (1.9 GB), `qwen2.5:7b` (4.7 GB) | Installed, measured in Phase 6 | LLM baseline |
| Ollama `bge-m3` (1.2 GB), `nomic-embed-text` | Installed | Semantic retrieval candidate (only if it beats fuzzy matching; see §7) |
| whisper.cpp (`whisper-cli`, `whisper-server`) + ggml-small, large-v3-turbo q5_0 | Installed, measured in Phase 7 | STT baseline |
| HF cache: `mlx-community/whisper-small-mlx`, `faster-whisper-large-v3-turbo`, sherpa-onnx parakeet (no Indic) | On disk, but needs the `mlx` Python package to run | MLX Whisper candidate |
| HF cache: `k2-fsa/OmniVoice` (3 GB, 600+ languages incl. all six) | On disk, but needs PyTorch to run | **Model licence is CC-BY-NC (non-commercial).** Only for comparison listening unless the licence suits you |
| macOS voices: Isha/Aman (en-IN), Lekha (hi), Geeta (te), Vani (ta), others | Installed | TTS baseline and fallback |
| Python 3.9 system, `uv` | Installed | `uv` can create a pinned Python 3.11 env for the local services (a small download) |

## 3. Proposed architecture

```mermaid
flowchart LR
  subgraph Browser["Browser app (React, existing)"]
    MIC[Mic + AEC/NS/AGC] --> VAD[Silero VAD<br/>speech start/end, barge-in]
    VAD --> CAP[Utterance buffer]
    TURN[Turn FSM<br/>request ids, cancel tokens]
    ROUTER[Intent router]
    CTX[Context builder<br/>working + session memory]
    PLAN[Plan validator<br/>zod schemas, grounding]
    EXEC[Executor + confirmations<br/>EXISTING]
    SAYN[Spoken-text normaliser<br/>amounts, units, names]
    Q[Audio queue<br/>sentence chunks, cancel]
  end
  subgraph Local["Local services on 127.0.0.1 (optional)"]
    STT[STT provider<br/>whisper.cpp | MLX Whisper | IndicConformer]
    LLM[LLM provider<br/>Ollama Qwen/Gemma]
    TTS[TTS service<br/>Indic Parler-TTS | Kokoro | …]
  end
  CAP --> STT --> ROUTER
  ROUTER -- simple, confident --> EXEC
  ROUTER -- complex / reference / multi-step --> CTX --> LLM --> PLAN --> EXEC
  ROUTER -- uncertain amount or product --> CLAR[Clarify question] --> SAYN
  EXEC --> SAYN --> TTS --> Q
  SAYN -. fallback .-> BROWSERTTS[speechSynthesis]
  VAD -- user speaks while playing --> TURN --> Q
```

Every box on the right is behind a provider interface with a health check. If one is down, the app falls back to the browser equivalent within 1.5 s (as today), so **the app always works with no AI running**.

### 3.1 Provider interfaces (new, small)

```ts
interface SttProvider { name; health(); transcribe(wav16k, { lang, prompt, signal }): Promise<{ text; words?: { w; p }[]; confidence? }> }
interface LlmProvider { name; health(); plan(messages, schema, { signal }): Promise<unknown>; stream?(…) }   // extends today's
interface TtsProvider { name; health(); voices(lang); synth(text, { lang, voice, style, signal }): AsyncIterable<PcmChunk> }
interface VadProvider { start(stream, { onSpeechStart, onSpeechEnd(audio) }); stop() }
```

`whisper.ts`, `llm.ts` and `synthesis.ts` become the first implementations of these. No behaviour changes until a new provider is chosen.

### 3.2 Intent router (brief §6)

Three routes, decided per turn in < 10 ms:

1. **Fast path (parser).** The parser understood it, every product match is above the calibrated threshold, and no reference word is present ("it", "that", "same", "previous", "usko", "adi", "atha", "ota", "oita"…). Expected to cover most billing turns; measured in the benchmark.
2. **Reasoning path (LLM).** Parser returned UNKNOWN or partial; or the sentence has more than one clause/action ("…and put the rest on Ramesh's account"); or it contains a reference or a correction ("actually", "nahi", "kaadu", "illa", "na"); or it mixes languages the parser split badly.
3. **Clarify path.** A money amount or quantity has low recogniser confidence, or sits in a confusable pair (15/50, 13/30, 150/1500, 1.5/15); or a product/customer is ambiguous; or two instructions conflict. The assistant asks one short question and says nothing is done.

### 3.3 Tool calling: plans, not single actions

The LLM returns **a plan**: an ordered list of tool calls validated by zod schemas (zod is ~60 kB, MIT, the one new npm dependency in this phase). Tools wrap existing executor commands; none takes a shop id.

| Tool | Wraps | Side effect | Needs confirmation |
|---|---|---|---|
| `searchProducts`, `resolveProduct`, `getProductDetails`, `getProductPrice`, `getStockLevel` | `tools.ts` (exists) | none | — |
| `findCustomer`, `getCustomerBalance`, `getDailySales` | `tools.ts`, `domain/reports.ts` | none | — |
| `addBillItem`, `updateBillItem`, `removeBillItem` | ADD_ITEM / UPDATE_QUANTITY / UPDATE_PRICE / REMOVE_ITEM | draft only (reversible) | only uncertain items |
| `applyDiscount` | APPLY_DISCOUNT | draft only | — |
| `cancelBill` | CLEAR_BILL | draft only | yes (existing) |
| `confirmSale` (cash/UPI/credit) | SAVE_*_BILL | **money** | credit: yes (existing `confirm_credit`) |
| `recordPayment` | RECORD_PAYMENT | **money** | yes (existing `confirm_payment`) |
| `saveProductAlias` | learning `LearnRequest` | memory | yes (existing `confirm_learn`) |

Plan rules: draft tools run in order. **At most one money tool per plan, and it must be the last step.** It always stops at the existing confirmation, showing the total the executor computed. If any step fails, the turn stops there and says which step failed; earlier draft steps stay visible and can be undone. Every call carries `turnId` + step index as an idempotency key, so a retried or duplicated plan never adds an item twice. Grounding stays: ids only from what was retrieved this turn; quantities/prices/discounts only if said; totals and balances only ever come from the executor.

### 3.4 Context and memory (brief §7–8)

| Layer | Holds | Source of truth | Size |
|---|---|---|---|
| Working | active draft lines (id, name, qty, price), pending question, current customer, last 5 mentioned products/customers | executor state, read fresh each turn | always sent, ~300 tokens |
| Session | last 6 turns (heard → what was done), tool results, corrections; a deterministic summary when longer | in-memory per shop tab; cleared on shop switch | ≤ 600 tokens |
| Persistent | confirmed aliases, nicknames, units (exists), preferred language (exists), preferred voice + speed (new), confirmed pronunciations (new) | AppData `learned` / settings; reviewable and deletable in "What your assistant knows" | only the items relevant to the turn |

References are resolved **deterministically first**: "it" refers to the last mentioned line or the bill; "the rice" refers to the draft line whose product matches. The LLM gets the resolved candidates, not raw history. A guess is never stored as memory: only confirmed actions write to `learned`, as now.

### 3.5 Responses and the spoken-number normaliser (brief §5 of the voice doc, §14)

Replies stay **built from the executor's result** (structured: action, items, amounts in paise), using per-language phrase templates rewritten to sound natural and short ("ठीक है, कुल 180 रुपये हुए।", "సరే, మొత్తం 180 రూపాయలు."). The LLM may choose the *phrasing variant* but never writes a number.

A new deterministic `speakAmount(paise, lang)` / `speakQty(milli, unit, lang)` turns values into words:
- Indian grouping: ₹1,25,000 → "ek lakh pachchees hazaar rupaye" / "లక్ష ఇరవై ఐదు వేల రూపాయలు".
- Paise: ₹99.50 → "ninyanve rupaye pachaas paise".
- Units: 1.5 kg → "dedh kilo" / "ఒకటిన్నర కిలో"; 250 g, 750 ml.

The TTS engine receives words, never digits, so it cannot misread an amount. This module gets unit tests in all six languages before any voice model is chosen.

### 3.6 Turn state machine and barge-in (brief §15–16)

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Listening: mic tap / wake
  Listening --> SpeechDetected: VAD start
  SpeechDetected --> Transcribing: VAD end
  Transcribing --> Understanding
  Understanding --> Clarifying: uncertain
  Understanding --> Preparing: plan ok
  Preparing --> AwaitingConfirmation: money step
  Preparing --> Executing: draft steps
  AwaitingConfirmation --> Executing: "haan" / tap
  AwaitingConfirmation --> Cancelled: "nahi" / tap
  Executing --> Responding
  Clarifying --> Speaking
  Responding --> Speaking
  Speaking --> Listening: done (conversation mode)
  Speaking --> Interrupted: VAD start during playback
  Interrupted --> SpeechDetected
  Transcribing --> Error
  Understanding --> Error
  Error --> Recovering --> Idle
```

- The conversation FSM (above) is separate from the transaction state (executor `pending` + draft).
- **Barge-in:** when VAD hears speech during playback, the audio queue stops within one audio chunk and the new utterance is processed. Stopping speech **never** undoes a completed action. The executor result is already committed and the screen shows it.
- **Stale responses:** every turn gets an id. A reply, tool result or audio chunk carrying an older id than the current turn is dropped.
- **Hearing itself:** browser echo cancellation stays on. While the app is speaking, VAD uses a higher threshold. The test plan checks that the app's own reply never becomes a command. If this check fails on a device, barge-in is turned off there and the app falls back to today's "mic closed while speaking".

## 4. Model shortlist and how each will be decided

Nothing is chosen until measured on this Mac with the benchmark in §6. Licences must be confirmed from each model's own page at download time. The notes below are what I expect to verify, not verified facts.

| Role | Candidates | Expected notes to verify |
|---|---|---|
| STT | whisper.cpp small / large-v3-turbo (have); **MLX Whisper** (have weights, need `mlx`); **AI4Bharat IndicConformer** (Indic-specific, needs NeMo/ONNX runtime); browser recognition (fallback) | IndicConformer is likely strongest on native-script Indic; whisper is better on English code-mixing. A per-language choice is allowed |
| VAD | **Silero VAD** (ONNX, ~2 MB, MIT) via onnxruntime-web; browser AEC/NS/AGC; RNNoise (only if it improves WER, never by default) | Must not hurt WER; measured with/without |
| LLM | qwen2.5:3b, qwen2.5:7b (have); **Qwen3-4B**, **Gemma 3 4B** (download) | Scored on plan validity, tool choice, references, code-mixed understanding, p50/p95 latency, RAM. 16 GB RAM means one 4–5 GB LLM plus STT plus TTS at most |
| Embeddings | bge-m3 (have) + small FAISS-free in-memory index | Only if it raises product accuracy over fuzzy matching on the 300-utterance set; otherwise not added |
| TTS | **AI4Bharat Indic Parler-TTS** (all six languages + Indian English, prompt-described voice; expected Apache-2.0, possibly gated on HF); **IndicF5** (licence to check); **Kokoro-82M** (English + Hindi only, Apache-2.0, fast); OmniVoice (have; CC-BY-NC); Chatterbox / F5-TTS (licences/coverage to check); macOS voices (fallback) | Ranked by your rule: financial pronunciation first, then clarity, native pronunciation, naturalness, consistency, speed |

Voice identity: start with a warm, mature female voice described in the Parler prompt (same description in every language for consistency), plus a calm male option. Neither will be a clone of a real person.

## 5. Zero-cost deployment shape

| Mode | Runs | Notes |
|---|---|---|
| Fully local | Static app (Docker as today) + `whisper-server` + Ollama + `billflow-voice` (new Python TTS/STT service via `uv`) on 127.0.0.1 | One `scripts/local-ai.sh` starts them. No credentials |
| Optional online | Free-tier providers behind the same interfaces, off by default, with a note that shop data leaves the machine | Quota errors fall back to local or basic |
| Basic | Parser + executor + browser voice + typing | Works on any phone today |

A hosted frontend (Vercel/Docker) can call `http://127.0.0.1` services on the shopkeeper's own machine. That needs CORS and Chrome's Private Network Access headers on the local services. Heavy models are never hosted on Vercel.

## 6. Benchmark plan (brief §20, voice §10)

- **≥ 120 commands**: 20 per language including code-mixed (te-en, hi-en, ta-en, mr-en, bn-en). Each covers simple, compound, references, corrections, ambiguous products, confusable amounts, nicknames, confirmations, cancellations, a cross-shop attempt, the model down and a tool failing. Stored as fixtures with the expected tool plan and expected books.
- **Audio**: synthetic speech (as before) **plus recorded human speech**. I cannot record shopkeepers: you (or friends) would read the fixture sentences once per language, about 10 minutes each. Noise conditions are mixed in from free noise recordings (fan, traffic, chatter) at 3 SNRs.
- **Metrics**: WER/CER, product/quantity/amount accuracy, intent and tool accuracy, argument validity, reference resolution, books identical to expected, stage latencies (VAD → STT → route → LLM → execute → first audio) as median and p95, RAM per service.
- **Voice**: generated samples for every candidate × language, blind A/B pages for listening (native speakers rate; I don't score naturalness myself). Financial sentences (₹15/₹50, ₹150/₹1,500, ₹1,25,000, ₹99.50, 1.5 kg, 250 g, 750 ml, ₹2,450 balance) are checked by transcribing the generated audio and by listeners. Any wrong amount disqualifies the voice for that language.

## 7. Implementation phases (each verified before the next)

| # | Phase | Output | Verified by |
|---|---|---|---|
| A | Provider interfaces + turn ids/cancel tokens; current providers behind them | No behaviour change | Existing 249 unit + 14 e2e tests still pass |
| B | Spoken-number normaliser (6 languages) + natural reply templates | `speakAmount`, `speakQty` | Unit tests incl. all brief examples |
| C | Silero VAD + speech start/end + AEC/AGC settings; STT benchmark harness incl. MLX Whisper (+ IndicConformer if approved) | VAD provider, STT report | WER/latency table; "no self-hearing" test |
| D | Router (3 routes) + confusable-amount clarification + reference resolver | `assistant/router.ts`, `context.ts` | Fixture accuracy; books identical |
| E | Plan-based tool calling with zod, idempotency, atomic money step | `assistant/plan.ts` | Every rejection path tested with a fake model; live model scores |
| F | Session memory + summary; preferred voice; pronunciation memory | memory module, settings | Unit tests; review/delete screen |
| G | TTS service + candidates + samples + blind A/B page | `billflow-voice` service, sample folder | **Your listening approval** before integration |
| H | Streaming LLM, sentence-level TTS, audio queue, barge-in | FSM in `voiceController` | e2e with fake providers; interruption tests |
| I | Latency and memory tuning (warm-up, keep-alive, quantisation, caching of fixed phrases) | latency report (median/p95) | Measured |
| J | Full multilingual benchmark | MULTILINGUAL_BENCHMARKS.md | Real numbers only |
| K | Local-AI setup script, deployment notes, security review | LOCAL_AI_SETUP.md, FINALE_DEPLOYMENT.md, SECURITY_AND_PRIVACY.md | Fresh-machine run-through |

The twelve requested documents are written as each phase lands, each marking what is built and measured versus proposed.

## 8. Decisions and downloads that need your approval

Per the working rules, nothing below is downloaded until you say so. Sizes are approximate and will be checked before downloading.

| # | Item | Approx. size | Needed for |
|---|---|---|---|
| 1 | `zod` (npm) | < 1 MB | Phase E schemas |
| 2 | Silero VAD model + `onnxruntime-web` (npm) | ~2 MB + ~10 MB | Phase C |
| 3 | Python 3.11 env via `uv` + `mlx-whisper` | ~100 MB | MLX Whisper benchmark |
| 4 | Ollama `qwen3:4b` and `gemma3:4b` | ~2.5 GB + ~3.3 GB | LLM comparison |
| 5 | PyTorch + transformers + **Indic Parler-TTS** (may need a free Hugging Face login to accept its terms) | ~1 GB + ~3.5 GB | The main TTS candidate |
| 6 | Kokoro-82M | ~0.35 GB | Fast English/Hindi voice |
| 7 | IndicF5 / Chatterbox / F5-TTS | ~1–3 GB each | Extra TTS candidates; only after licences check out |
| 8 | AI4Bharat IndicConformer + runtime | ~1–2.5 GB | Indic STT candidate |
| 9 | Use the already-downloaded OmniVoice for listening comparison only | 0 (on disk) | Its licence is non-commercial |

Also yours to decide:
- **a.** Barge-in on by default, or only in a "conversation mode" toggle (safer on phones without good echo cancellation)?
- **b.** Will you or others record the benchmark sentences (about 10 minutes per language)? Without this, all speech results stay synthetic.
- **c.** Is BillFlow commercial? That rules non-commercial models (OmniVoice, possibly F5-TTS) in or out.

## 9. Known limits, stated now

- On 16 GB, an 8B LLM plus a neural TTS plus whisper will not all stay loaded. The design keeps one LLM of at most ~5 GB and loads TTS lazily.
- The ~2 s first-response target is realistic on the parser path. On the LLM path it depends on the model (Phase 6 measured 0.2–4.2 s) and is reported as measured, not promised.
- Browser echo cancellation varies by device. Barge-in is verified per device class, not assumed.
- Neural Indic TTS on Apple Silicon may run slower than real time. Short fixed phrases ("Theek hai", "Kitna?") can be cached; amounts cannot be pre-recorded.
