# Local AI setup (macOS, Apple silicon, ₹0)

Everything here is optional. The app is complete without it.

## 1. Language model (understands unusual sentences)

```bash
brew install ollama && ollama serve &
ollama pull qwen3:4b        # 2.5 GB download, ~2.9 GB in memory (measured)
```

Then turn on Settings → Local AI → "Understand more sentences". The address is `http://localhost:11434` and the model `qwen3:4b`.

## 2. Speech recognition on this computer (optional)

whisper.cpp `whisper-server` on port 8080. See the in-app hint in Settings → Speech recognition.

## 3. Premium voice service (in evaluation)

See `services/voice/README.md`. It needs `uv` and Python 3.11. Kokoro downloads about 330 MB on first use.

## 4. Conversation mode

Settings → Local AI → Conversation mode. The first time, the app speaks once to test whether the microphone hears it; barge-in depends on the result.

## Gated models (need the owner's Hugging Face login)

Indic Parler-TTS, IndicF5 and IndicConformer need you to accept their terms while logged in to Hugging Face:

```bash
.venv/bin/huggingface-cli login
```

Then accept the terms on each model page. Claude does not handle your token.
