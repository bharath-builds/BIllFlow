#!/usr/bin/env bash
# Start everything BillFlow uses on this computer, then warm the voices, so the first reply
# in every language is the natural one (Telugu: OmniVoice) and never the device voice.
#   npm run stage          start what is not running, warm voices, print a status table
#   npm run stage -- stop  stop what this script started
# Logs: .stage/*.log. Nothing here talks to the internet (models are already downloaded).
set -u
cd "$(dirname "$0")/.."
ROOT="$PWD"
LOGS="$ROOT/.stage"
mkdir -p "$LOGS"

up() { curl -fs -m 2 -o /dev/null "$1"; }

start() { # name, health url, command...
  local name=$1 url=$2; shift 2
  if up "$url"; then echo "  $name: already running"; return; fi
  echo "  $name: starting"
  nohup "$@" >"$LOGS/$name.log" 2>&1 &
  echo $! >"$LOGS/$name.pid"
}

if [ "${1:-}" = "stop" ]; then
  for f in "$LOGS"/*.pid; do
    [ -e "$f" ] || continue
    kill "$(cat "$f")" 2>/dev/null && echo "stopped $(basename "$f" .pid)"
    rm -f "$f"
  done
  exit 0
fi

echo "Starting BillFlow services…"
start ollama http://127.0.0.1:11434/api/tags ollama serve
start voice http://127.0.0.1:8765/health env BILLFLOW_DEMO_VOICES=1 BILLFLOW_IDLE_UNLOAD_S=0 \
  services/voice/.venv-internal/bin/python -m uvicorn --app-dir services/voice server:app --host 127.0.0.1 --port 8765
start voice-stt http://127.0.0.1:8766/health env HF_HUB_OFFLINE=1 BILLFLOW_IDLE_UNLOAD_S=0 \
  services/voice/.venv/bin/python -m uvicorn --app-dir services/voice server:app --host 127.0.0.1 --port 8766
whisper_url="http://127.0.0.1:${WHISPER_PORT:-8080}/"
if up "$whisper_url" || bash scripts/start-whisper.sh --check; then
  start whisper "$whisper_url" bash scripts/start-whisper.sh
  wait_whisper=1
else
  echo "  whisper: offline Hindi/English listening unavailable (see SETUP.md, Offline speech)"
  wait_whisper=0
fi
start app http://localhost:5174 env VITE_SUPABASE_URL= VITE_SUPABASE_PUBLISHABLE_KEY= npx vite --port 5174 --strictPort

wait_for() { # name, url, seconds
  for _ in $(seq 1 "$3"); do up "$2" && return 0; sleep 1; done
  echo "  $1: did not come up in $3 s (see .stage/$1.log)"; return 1
}
wait_for ollama http://127.0.0.1:11434/api/tags 30
wait_for voice http://127.0.0.1:8765/health 90
wait_for voice-stt http://127.0.0.1:8766/health 90
wait_for app http://localhost:5174 30
if [ "$wait_whisper" = 1 ]; then wait_for whisper "$whisper_url" 30; fi

echo "Warming voices (Telugu OmniVoice takes ~25 s the first time)…"
warm() {
  local r; r=$(curl -fs -m 300 -X POST http://127.0.0.1:8765/warm -H 'content-type: application/json' -d "{\"lang\":\"$1\",\"voice\":\"$2\"}")
  echo "  $1 $2: ${r:-failed}"
}
warm hi kokoro:hf_alpha
warm en kokoro:bf_emma
warm te omnivoice:female
# Load the local AI model too, so the first unclear sentence is not a cold start.
curl -fs -m 120 http://127.0.0.1:11434/api/generate -d '{"model":"qwen3:4b","prompt":"ok","stream":false,"options":{"num_predict":1}}' >/dev/null && echo "  local AI: qwen3:4b loaded"

echo
echo "Status:"
for s in "ollama http://127.0.0.1:11434/api/tags" "voice http://127.0.0.1:8765/health" "voice-stt http://127.0.0.1:8766/health" "app http://localhost:5174" "whisper $whisper_url"; do
  set -- $s; if up "$2"; then echo "  ✓ $1"; else echo "  ✗ $1"; fi
done
echo
echo "Open http://localhost:5174  ·  Settings → Stage readiness for the microphone and service checks."
