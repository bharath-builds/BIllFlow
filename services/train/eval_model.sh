#!/usr/bin/env bash
# Score one model on one benchmark split through mlx_lm.server, identically for
# the original Qwen3 and for any LoRA checkpoint.
#
#   ./eval_model.sh <label> <split> [adapter-file]
#   ./eval_model.sh base dev
#   ./eval_model.sh ckpt300 dev adapters/0000300_adapters.safetensors
#
# Writes services/voice/bench/understanding-<split>-<label>.json (accuracy,
# wrong actions, latency) and services/train/mem-<label>-<split>.txt (server memory).
set -euo pipefail
cd "$(dirname "$0")"
LABEL=$1; SPLIT=$2; ADAPTER=${3:-}
PORT=8089
MODEL=mlx-community/Qwen3-4B-4bit
ARGS=(--model "$MODEL" --port "$PORT" --temp 0 --max-tokens 200 --chat-template-args '{"enable_thinking":false}')
if [[ -n "$ADAPTER" ]]; then
  # mlx_lm loads adapters.safetensors from a directory with the adapter config.
  DIR=$(mktemp -d /tmp/lora-XXXX)
  cp adapters/adapter_config.json "$DIR/"
  cp "$ADAPTER" "$DIR/adapters.safetensors"
  ARGS+=(--adapter-path "$DIR")
fi
.venv/bin/python -m mlx_lm server "${ARGS[@]}" > "server-$LABEL.log" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
until curl -sf "http://localhost:$PORT/v1/models" > /dev/null; do sleep 1; done
cd ../..
SPLIT=$SPLIT LLM=mlx:http://localhost:$PORT SEMANTIC=bge-m3 LABEL=$LABEL \
  npx vitest run --config vitest.live.config.ts understanding > /dev/null 2>&1 || echo "benchmark run failed"
# Physical memory of the server process (MLX allocates in unified memory, which footprint counts).
footprint -p "$PID" 2>/dev/null | grep -E "Footprint|phys_footprint" | head -2 > "services/train/mem-$LABEL-$SPLIT.txt" || ps -o rss= -p "$PID" > "services/train/mem-$LABEL-$SPLIT.txt"
