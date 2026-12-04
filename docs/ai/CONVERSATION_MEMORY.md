# Conversation memory

## Built

| Memory | What it holds |
|---|---|
| Within a turn | The open question (`PendingAction`) and the last customer mentioned (`lastCustomerId`), so "unko yaad dilao" works. |
| Recent context for the LLM | The last 6 exchanges (heard / reply), sent only with the LLM request. |
| Shop memory (learned names) | Nicknames and product names the shopkeeper taught. Saved only after a confirmed action. Visible and deletable in "What the assistant knows". |

## Proposed (Phase F, not built)

- A session summary when the history is long.
- A pronunciation memory, for the TTS service.
- A preferred voice per shop.

## Privacy

Everything stays on the device, or in the shop's own cloud backup. The LLM is local (Ollama), and nothing is sent elsewhere.
