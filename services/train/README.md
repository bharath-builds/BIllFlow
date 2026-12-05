# Planner LoRA (Qwen3 4B, MLX)

A small LoRA adapter for the local planner model, trained on this Mac with MLX (free, local).

## Why it exists

The understanding benchmark (`tests/live/understanding.livetest.ts`) showed that after hybrid retrieval, the right product was offered to the model in 26 of 28 cases where it still answered "none", and that each full JSON answer costs about 2 s at this Mac's ~28 tokens/s. The adapter teaches two things: pick the offered product whose kind fits, and answer in compact JSON.

## Data: synthetic, and labelled as such

`scripts/train/makeData.ts` builds every example with the app's real prompt (`buildMessages`) and a label known by construction. The training data is generated, not recorded from shops.

- **Held-out hygiene.** No product that only the held-out test set asks for is a training product, and the training customer names differ from both benchmark sets. `tests/live/train-data.livetest.ts` fails if a test-only target appears.
- **Generate:**

  ```bash
  MAKE_TRAIN=1 npm run test:live -- train-data
  ```

## Train

Free Ollama's memory first (`ollama stop qwen3:4b`), then:

```bash
cd services/train && .venv/bin/python -m mlx_lm lora -c lora.yaml
```

## Evaluate

Serve base + adapter, then run the benchmark against it:

```bash
cd services/train && .venv/bin/python -m mlx_lm server --model mlx-community/Qwen3-4B-4bit --adapter-path adapters --port 8089
```

```bash
SPLIT=test LLM=mlx:http://localhost:8089 SEMANTIC=bge-m3 LABEL=lora npm run test:live -- understanding
```

The base model is scored the same way (no `--adapter-path`), so both go through the same server.

## Licence

Qwen3 4B is Apache-2.0. The adapter is derived from it and from data written for this project.
