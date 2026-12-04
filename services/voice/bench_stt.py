"""
Speech-to-text benchmark with MLX Whisper on Apple silicon.

Each command in tests/fixtures/human-speech/commands.json is spoken by this
Mac's built-in voice for the language (`say`), converted to 16 kHz mono and
transcribed by every model given. This is SYNTHETIC speech: one clean voice
per language, no shop noise, no accents. It measures speed and memory and
gives an optimistic accuracy; it does not replace recordings of real people.

Writes services/voice/bench/stt-<model>.json: transcript and latency per
command, plus peak memory. tests/live/stt-intent.livetest.ts then runs each
transcript through the app's parser and scores the intent.

    .venv/bin/python bench_stt.py mlx-community/whisper-small-mlx mlx-community/whisper-large-v3-turbo
"""

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import mlx_whisper
import psutil

ROOT = Path(__file__).resolve().parents[2]
COMMANDS = ROOT / "tests/fixtures/human-speech/commands.json"
OUT = Path(__file__).resolve().parent / "bench"

# macOS voices per language. Marathi has no system voice: the Hindi voice reads
# the Devanagari text, which is a further handicap and is reported as such.
VOICES = {"hi": "Lekha", "en": "Isha", "te": "Geeta", "ta": "Vani", "mr": "Lekha", "bn": "Piya"}


def synth(text: str, voice: str, wav: Path) -> None:
    aiff = wav.with_suffix(".aiff")
    subprocess.run(["say", "-v", voice, "-o", str(aiff), text], check=True)
    subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", str(aiff), str(wav)], check=True)
    aiff.unlink()


def machine() -> str:
    try:
        cpu = subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True).stdout.strip()
        mem = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True).stdout) / 2**30
        return f"{cpu}, {mem:.0f} GB"
    except Exception:
        return sys.platform


def main(models: list[str]) -> None:
    OUT.mkdir(exist_ok=True)
    cmds = json.loads(COMMANDS.read_text())["commands"]
    tmp = Path(tempfile.mkdtemp(prefix="stt-bench-"))
    for c in cmds:
        synth(c["text"], VOICES[c["lang"]], tmp / f"{c['id']}.wav")
    proc = psutil.Process(os.getpid())
    for model in models:
        rows = []
        peak = proc.memory_info().rss
        # Warm-up: the first call loads the weights; it is timed separately.
        t0 = time.perf_counter()
        mlx_whisper.transcribe(str(tmp / f"{cmds[0]['id']}.wav"), path_or_hf_repo=model, language=cmds[0]["lang"])
        load_ms = (time.perf_counter() - t0) * 1000
        for c in cmds:
            wav = tmp / f"{c['id']}.wav"
            t = time.perf_counter()
            r = mlx_whisper.transcribe(str(wav), path_or_hf_repo=model, language=c["lang"], temperature=0.0, condition_on_previous_text=False)
            ms = (time.perf_counter() - t) * 1000
            peak = max(peak, proc.memory_info().rss)
            audio_s = (wav.stat().st_size - 44) / 32000
            rows.append({"id": c["id"], "lang": c["lang"], "said": c["text"], "intent": c["intent"], "heard": r["text"].strip(), "ms": round(ms), "audio_s": round(audio_s, 2)})
            print(f"{model.split('/')[-1]:28} {c['id']:6} {ms:7.0f} ms  {r['text'].strip()}", flush=True)
        name = model.split("/")[-1]
        report = {
            "model": model,
            "synthetic": True,
            "voices": VOICES,
            "machine": machine(),
            "load_ms": round(load_ms),
            "peak_rss_mb": round(peak / 2**20),
            "rows": rows,
        }
        (OUT / f"stt-{name}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:] or ["mlx-community/whisper-small-mlx"])
