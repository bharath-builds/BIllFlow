# Conversation state machine

```
idle ─(mic)─► listening ─(VAD end / stop)─► processing ─► speaking ─► idle | clarify | error
                 ▲                                            │
                 └──── conversation mode: listen again ◄──────┘   (a pause ends it)
speaking ─(barge-in: VAD hears the shopkeeper; only if the self-test passed)─► voice stops ─► listening
any ─(cancel / new turn)─► previous turn aborted; its result is dropped
```

## Pending actions

The executor's `PendingAction` is the open question: need_rate, choose_product, price_kind, confirm_credit (bound to a fingerprint), confirm_payment, confirm_uncertain, confirm_customer, create_customer, confirm_learn, create_product, confirm_reverse.

- Only the executor moves it.
- A new command, as opposed to an answer, closes it.
- The LLM is never consulted while one is open.

## Code

- `state/voiceController.ts`: `respond`, `startListening(continuing)`, `cancelVoice`.
- `ai/turns.ts`: turn ids.
- `voice/bargeIn.ts`.
