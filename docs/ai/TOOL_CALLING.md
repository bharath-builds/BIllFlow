# Tool calling (LLM plans)

## Contract (built, `src/assistant/assist.ts`)

The model answers with one JSON object: a single proposal, or

```json
{"action":"plan","steps":[ … ]}
```

with two or three steps.

**Shape.** It is checked by zod (`ProposalSchema`). A missing, empty or null field all mean "not said". A number sent as a string, an unknown unit, an empty item list or more than 10 items are rejected as `bad_value`.

**Grounding** (after the shape check):

| Rejection | When |
|---|---|
| `unknown_product` | A product id that was not offered. |
| `unknown_customer` | A customer id that was not offered. |
| `invented_number` | Any quantity, price or amount not said in the sentence. Number words count. |
| `bad_plan` | More than three steps, more than one money step, or a money step that is not the last step. |

**Execution.** Steps run in order through the same executor as spoken commands. Execution stops at the first question, warning or error; the rest waits for the answer. Messages are the executor's, so every amount spoken is a stored amount.

## Money safety

| Action | Authorisation |
|---|---|
| Cash or UPI bill | The shopkeeper's own words ("cash", "UPI se") or a tap. The LLM cannot propose it. |
| Credit bill | Always asks; the question names the bill and the new balance. |
| Payment | Always asks, with the amount. |
| Reverse | Always asks. |

## Bound confirmations

- A credit confirmation stores `draftFingerprint`: every line, the discount and the total.
- If the bill changes before "haan", whether by a tap, a voice edit or anything else, the old yes no longer applies. The app says "Bill badal gaya hai…" and asks again with the new numbers (`tests/executor.test.ts`).
- Payments store the customer and the exact amount.

## Idempotency and cancellation

- **One bill per draft.** The draft id is the bill's key, so the same draft can never be saved twice (`DUPLICATE_BILL`). It persists across reloads.
- **One turn at a time.**
  - Every turn gets an id and an AbortSignal (`src/state/turns.ts`).
  - A newer turn, or the cancel button, aborts the model request at once.
  - A stale result is dropped before anything is applied, because the planner only proposes and `apply()` commits.
- **Committed is committed.** Dropping a stale reply never reverses a commit: commits happen synchronously, for the current turn only, and are undone only through an explicit, confirmed reversal.
