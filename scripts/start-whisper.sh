#!/usr/bin/env bash
# Start whisper.cpp's server for offline speech recognition (port 8080).
# The model is looked up in this order, so the repo does not depend on one machine's folders:
#   1. $WHISPER_MODEL
#   2. ./models/whisper/ggml-large-v3-turbo-q5_0.bin   (inside this repo; git-ignored)
#   3. ~/.cache/whisper/ggml-large-v3-turbo-q5_0.bin
# Get the model once (about 550 MB) from https://huggingface.co/ggerganov/whisper.cpp
# and put it in one of those places. whisper-server comes from `brew install whisper-cpp`.
set -euo pipefail
NAME="ggml-large-v3-turbo-q5_0.bin"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
for candidate in "${WHISPER_MODEL:-}" "$HERE/models/whisper/$NAME" "$HOME/.cache/whisper/$NAME"; do
  if [ -n "$candidate" ] && [ -f "$candidate" ]; then
    if [ "${1:-}" = "--check" ]; then command -v whisper-server >/dev/null; exit $?; fi
    exec whisper-server -m "$candidate" --host 127.0.0.1 --port "${WHISPER_PORT:-8080}"
  fi
done
echo "Whisper model not found. Set WHISPER_MODEL=/path/to/$NAME or place it in $HERE/models/whisper/." >&2
exit 1
