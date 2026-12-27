"""
Held-out speech check: tests/fixtures/human-speech/heldout.json, spoken by this
Mac's voices (`say`, as bench_stt.py), transcribed by the recognisers the app
uses, through their running servers:

  IndicConformer   POST http://127.0.0.1:8766/stt?lang=..   (hi, te, ta, mr, bn)
  whisper.cpp      POST http://127.0.0.1:8080/inference      (hi, en)

Writes bench/heldout-<engine>.json in the bench_stt.py row shape; score with
`npm run test:live -- stt-heldout`. The set was never used to tune the repair
step or the parser, so it shows whether fixes made on commands.json generalise.
SYNTHETIC speech: a check, not a measure of real counters.

    python3 bench_heldout.py
"""

from __future__ import annotations

import json
import subprocess
import tempfile
import time
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parents[2]
ROOT = HERE.parent.parent
SET = ROOT / "tests/fixtures/human-speech/heldout.json"
VOICES = {"hi": "Lekha", "en": "Isha", "te": "Geeta", "ta": "Vani", "mr": "Lekha", "bn": "Piya"}
ENGINES = {
    "indic-conformer-600m-ctc": {"langs": {"hi", "te", "ta", "mr", "bn"}},
    "whisper-large-v3-turbo-q5": {"langs": {"hi", "en"}},
}


def synth(text: str, voice: str, wav: Path) -> None:
    aiff = wav.with_suffix(".aiff")
    subprocess.run(["say", "-v", voice, "-o", str(aiff), text], check=True)
    subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", str(aiff), str(wav)], check=True)


def conformer(wav: bytes, lang: str) -> str:
    req = urllib.request.Request(f"http://127.0.0.1:8766/stt?lang={lang}", data=wav, headers={"Content-Type": "audio/wav"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())["text"]


def whisper(wav: bytes, lang: str) -> str:
    b = uuid.uuid4().hex
    parts = [
        f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="s.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode() + wav + b"\r\n",
        *[f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in {"language": lang, "temperature": "0", "response_format": "json"}.items()],
        f"--{b}--\r\n".encode(),
    ]
    req = urllib.request.Request("http://127.0.0.1:8080/inference", data=b"".join(parts), headers={"Content-Type": f"multipart/form-data; boundary={b}"})
    return json.loads(urllib.request.urlopen(req, timeout=120).read())["text"].strip()


def main() -> None:
    cmds = json.loads(SET.read_text())["commands"]
    tmp = Path(tempfile.mkdtemp(prefix="heldout-"))
    for c in cmds:
        synth(c["text"], VOICES[c["lang"]], tmp / f"{c['id']}.wav")
    for engine, cfg in ENGINES.items():
        run = conformer if engine.startswith("indic") else whisper
        rows = []
        for c in cmds:
            if c["lang"] not in cfg["langs"]:
                continue
            wav = (tmp / f"{c['id']}.wav").read_bytes()
            t = time.perf_counter()
            heard = run(wav, c["lang"])
            rows.append({"id": c["id"], "lang": c["lang"], "said": c["text"], "intent": c["intent"], "heard": heard, "ms": round((time.perf_counter() - t) * 1000), "audio_s": round((len(wav) - 44) / 32000, 2)})
            print(f"{engine[:12]} {c['id']:7} {heard}", flush=True)
        out = HERE / "bench" / f"heldout-{engine}.json"
        out.write_text(json.dumps({"model": engine, "synthetic": True, "voices": VOICES, "rows": rows}, ensure_ascii=False, indent=1))
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
