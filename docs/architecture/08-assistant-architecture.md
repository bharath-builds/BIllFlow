# 08 — Assistant Architecture

## 1. Principle

The assistant is an **interpreter and a dialog manager**, not a bookkeeper. It turns speech/text into **tool proposals**, asks what is missing, gets confirmation, and calls deterministic tools. Tools call the same application services as buttons. The AI layer has no write path to the database and never produces an amount that was not spoken, typed, looked up or computed by the domain core.

What exists today maps cleanly onto this: `parser.ts` is the NLU, `executor.ts`'s `followUp` / `PendingAction` / `confirm` is the dialog manager, and `domain/*` is the execution layer. The redesign separates those three explicitly and widens context.

## 2. Pipeline

```mermaid
flowchart LR
  A[Audio] --> VAD[VAD / push-to-talk]
  VAD --> STT[STT provider<br/>browser · Sarvam · Bhashini · Google]
  T[Typed text] --> N
  STT -->|transcript + confidence + n-best| N[Normalise<br/>NFC · digits · numbers · units]
  N --> NLU{NLU provider}
  NLU -->|deterministic parser default| IR[Intent + entities]
  NLU -->|optional LLM, constrained to tool schemas| IR
  IR --> CR[Context resolver<br/>screen · active draft · selected customer<br/>last referents · pending action]
  CR --> ER[Entity resolution<br/>findProduct · findCustomer<br/>via tools, read-only]
  ER --> V[Validation<br/>schema + domain pre-checks]
  V -->|missing / ambiguous| CL[Clarify question]
  V -->|consequential| CF[Confirmation with snapshot]
  V -->|safe| EX[Execute tool]
  CL --> TTS
  CF -->|haan| EX
  CF -->|nahi| CX[Cancel]
  EX --> SR[Structured result]
  SR --> NG[Response generator<br/>templates per language]
  NG --> TTS[TTS provider]
  SR --> UI[UI sync<br/>highlight · navigate · receipt]
  M[Manual buttons] --> EX
```

## 3. Conversation state machine

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Listening: mic tap / wake
  Idle --> Interpreting: text submitted
  Listening --> Transcribing: end of speech
  Listening --> Idle: cancel / timeout (no speech)
  Listening --> Error: mic denied / STT unavailable
  Transcribing --> Interpreting: final transcript
  Transcribing --> Error: STT failure
  Interpreting --> Clarifying: missing or ambiguous entity
  Interpreting --> AwaitingConfirmation: consequential tool
  Interpreting --> Executing: safe tool
  Interpreting --> Speaking: read-only answer / unknown ("samjha nahi")
  Clarifying --> Listening: auto-listen for answer (voice turn)
  Clarifying --> Interpreting: answer received
  Clarifying --> Idle: cancel / 30 min expiry
  AwaitingConfirmation --> Executing: confirm (snapshot still valid)
  AwaitingConfirmation --> Interpreting: correction ("nahi, 400")
  AwaitingConfirmation --> Completed: cancel → nothing written
  AwaitingConfirmation --> Clarifying: snapshot invalidated → re-ask
  Executing --> Speaking: result
  Executing --> Error: domain/infra error
  Speaking --> Completed: done
  Speaking --> Listening: barge-in (user taps mic)
  Completed --> Idle
  Error --> Speaking: explain + recovery hint
  Error --> Idle: dismissed
```

Today's `VoiceStatus` (`idle | listening | processing | clarify | speaking | success | error`) is a subset; it becomes this explicit machine (implemented as a small reducer, no library needed; XState optional). The pending action is **persisted** (`pending_actions`) so it survives refresh, with a 30-minute expiry and never auto-executes on restore.

## 4. Context model

```ts
interface AssistantContext {
  shopId: string; userId: string; role: Role;
  lang: Lang; replyLang: Lang;
  screen: { name: RouteName; entityId?: string };       // e.g. customer profile id
  activeDraft?: { id: string; lines: DraftLineSummary[]; totalPaise: number; lastLineId?: string };
  selectedCustomerId?: string;                           // from screen or explicit mention
  referents: { lastCustomerId?: string; lastProductId?: string; lastSaleId?: string; lastAmountPaise?: number };
  pending?: PendingAction;                               // at most one open at a time
  recentTurns: TurnSummary[];                            // last 6, no raw audio
}
```

Resolution rules:
- **Pronouns / ellipsis**: "unka", "uska", "unko" → `referents.lastCustomerId`; "aur do" → last line; "woh bhi" → last product.
- **Screen scoping**: on a customer profile, an amount-only utterance with payment words ("500 diye") binds to that customer.
- **Credit safety rule (kept from prototype)**: credit sales **never** use an implicit customer; a name or on-screen selection is required.
- **One pending action at a time**: a new unrelated command cancels the pending clarification (as today) but **not** a pending financial confirmation — that is re-asked: "Pehle Ramesh ka udhaar confirm karein ya cancel?"

## 5. Intents and tools

| Intent family | Example (Hindi/Hinglish) | Tool(s) | Confirm |
|---|---|---|---|
| Draft items | "daal 2 kilo 180, chawal 5 kilo" | `createBillDraft`?, `addBillItem`×n | No |
| Correct item | "chawal 6 kilo kar do", "nahi teen kilo" | `updateBillItem` | No |
| Remove item | "cheeni hata do" | `removeBillItem` | No |
| Discount | "10 rupaye kam", "5 percent" | `applyDiscount` | No |
| Tender | "cash", "UPI", "400 cash baaki khate" | `confirmSale` | Credit/partial: yes |
| Customer | "naya customer Suresh 98765…" | `findCustomer`, `createCustomer` | Yes (voice) |
| Repayment | "Ramesh ne 500 diye UPI se" | `recordRepayment` | Yes |
| Balance | "Ramesh ka kitna baaki" | `getOutstandingBalance` | — |
| Stock in | "50 kilo chawal aaya 2500 ka" | `addInventory` | Yes |
| Stock query | "chawal kitna bacha" | `getStockLevel` | — |
| Price | "tamatar 40 kilo kar do" (no draft line) | `updateProductPrice` | Yes |
| Expense | "bijli bill 800" | `recordExpense` | Above threshold |
| Reports | "aaj kitna bika", "is hafte ka hisaab" | `getDailySales`, `getBusinessSummary` | — |
| Corrections | "pichla bill cancel", "undo" | `undoDraft` / `cancelSale` | Cancel: yes |
| Return | "Ramesh ne 1 kilo cheeni wapas ki" | `recordReturn` | Yes |
| Meta | "haan", "nahi", "pehla", "ruko", "madad" | dialog control | — |

Draft-line vs price-list ambiguity: "daal ka rate 100 kar do" with daal on the active draft → `updateBillItem` (as today); without a draft line → `updateProductPrice` with confirmation.

## 6. NLU providers

```ts
interface NluProvider {
  id: 'deterministic' | 'llm';
  interpret(input: { text: string; nBest?: string[]; confidence?: number },
            ctx: AssistantContext, catalog: CatalogIndex): Promise<Interpretation>;
}
type Interpretation =
  | { kind: 'tools'; calls: ToolProposal[]; confidence: number }
  | { kind: 'dialog'; act: 'confirm' | 'cancel' | 'choose' | 'help' | 'repeat'; index?: number }
  | { kind: 'answer_slot'; slot: string; value: unknown }          // answer to a clarification
  | { kind: 'unknown' };
```

- **Deterministic (default, offline, free)**: today's `parseCommand` wrapped to emit `ToolProposal`s. Remains the authority for numbers, units and amounts in every mode.
- **LLM (optional, P2)**: called through the server provider proxy with tool JSON schemas and the context snapshot. Constraints:
  1. Output must validate against tool input schemas; invalid → fall back to deterministic.
  2. **Numeric grounding**: every money/quantity value in an LLM proposal must appear in the transcript (after number normalisation) or come from a tool lookup; otherwise rejected. The LLM cannot invent a price.
  3. LLM never sees other shops' data; context is the minimal snapshot.
  4. **Arbitration**: run deterministic first; if it returns a confident, complete interpretation, use it (fast path, ~5 ms). Otherwise call the LLM (≤ 1.5 s budget) and use its proposal if grounded; else ask a clarification.
- Product and customer matching always uses the deterministic matcher (phonetic + Levenshtein) over the shop's own aliases; the LLM may only pass a surface string.

## 7. Speech providers

```ts
interface SttProvider {
  id: string; supports(lang: Lang): boolean; offline: boolean;
  start(opts: { lang: Lang; hints: string[] /* product & customer names */ }): SttSession;
}
interface SttSession { onPartial(cb); onFinal(cb: (r: { text: string; confidence?: number; nBest?: string[] }) => void);
                       onError(cb); stop(): void; abort(): void; }
interface TtsProvider { id: string; voices(lang): Voice[]; speak(text: string, opts): Promise<void>; stop(): void; }
```

| Provider | Type | Keys | Notes |
|---|---|---|---|
| Browser Web Speech | STT + TTS | none | Default. Chrome/Edge STT needs network. |
| Sarvam AI / AI4Bharat-Bhashini | STT + TTS (Indic) | server-side | Best Indic accents; via proxy. Candidate for finale. |
| Google Cloud STT/TTS | STT + TTS | server-side | Phrase hints with catalogue names |
| On-device (Whisper/Vosk WASM) | STT | none | Research spike in P2; size/latency risk on low-end Android |

Provider selection: shop preference → capability check → fallback chain → text input. The UI always shows which provider is active. Audio is streamed only while the user is talking (push-to-talk default), never recorded or stored.

Barge-in: tapping the mic while speaking stops TTS immediately (existing `stopSpeaking`) and starts listening. The mic is never open while TTS plays (existing guarantee, kept).

## 8. Clarification and confirmation

- **Clarification** asks for exactly one missing slot, in the shop language, with buttons for the top options (existing `need_rate`, `choose_product`, `price_kind` + new `which_customer`, `which_mode`, `which_sale`, `remaining_tender`).
- **Confirmation** shows a structured card (amounts from the domain, not from text) and accepts "haan/theek hai/yes/confirm" or a tap. The card holds a `snapshot_hash` of the inputs; execution recomputes and compares.
- **Corrections during confirmation**: "nahi, 400" → re-interpret as a slot update on the pending proposal, then re-confirm.
- **Cancellation**: "ruko/cancel/rehne do" at any state → abort current turn; pending financial confirmation discarded; nothing written.

## 9. Multilingual behaviour

- All six lexicons active at once (code-mixing), as today; reply language = shop setting (can differ from UI language).
- Numbers are normalised per language before any provider sees them (existing `numbers.ts`).
- Response text comes from language packs with slots filled from structured results (amounts formatted by `spokenAmount`), so the LLM never writes the user-facing amount.
- Native-speaker review of te/ta/mr/bn packs is a P1 task.

## 10. Observability and evaluation

- Every turn logs: provider ids, latency per stage, intent, tool calls, outcome (`executed | clarified | confirmed | cancelled | unknown | error`), correction-within-2-turns flag. No audio; transcripts retained 30 days for quality, then nulled.
- **Golden corpus**: recorded pilot utterances with expected tool calls, run in CI against the deterministic provider (and nightly against LLM provider). Regression = build failure.
- Metrics: task success rate, clarifications per bill, correction rate, median voice-to-result latency (target < 1.5 s deterministic path on mid-range Android).
