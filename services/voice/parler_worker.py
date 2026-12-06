"""
Indic Parler-TTS worker (AI4Bharat, Apache-2.0) for the voice service.

Parler needs its own environment (.venv-indic: sentencepiece 0.2.0 with
protobuf 4.25), which has no web server, so server.py starts this file as a
child process in that environment and talks to it over stdin/stdout.

Protocol, one request at a time:
    stdin   one JSON line: {"text": "...", "name": "Lalitha"}
    stdout  one JSON line: {"ok": true, "rate": 44100, "samples": N}
            then N float32 little-endian samples
            (or {"ok": false, "error": "..."} and nothing more)

The voice is the one the owner picked by blind listening on 2026-12-05: the
same description and seed (7) as make_samples.py. fp16 on MPS (measured in
bench/parler-fp16.json), else fp32 on CPU.

    .venv-indic/bin/python parler_worker.py
"""

from __future__ import annotations

import json
import sys

import numpy as np
import torch
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer

REPO = "ai4bharat/indic-parler-tts"


def description(name: str) -> str:
    return f"{name} speaks in a warm, friendly tone at a moderate pace. The recording is very clear and close-sounding, with no background noise."


def main() -> None:
    out = sys.stdout.buffer
    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    dtype = torch.float16 if dev == "mps" else torch.float32
    model = ParlerTTSForConditionalGeneration.from_pretrained(REPO, torch_dtype=dtype).to(dev)
    tok = AutoTokenizer.from_pretrained(REPO)
    desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    rate = model.config.sampling_rate
    descs: dict[str, object] = {}
    print(json.dumps({"ready": True, "rate": rate, "device": dev}), file=sys.stderr, flush=True)

    for line in sys.stdin:
        try:
            req = json.loads(line)
            name = req["name"]
            if name not in descs:
                descs[name] = desc_tok(description(name), return_tensors="pt").to(dev)
            d = descs[name]
            p = tok(req["text"], return_tensors="pt").to(dev)
            torch.manual_seed(7)
            with torch.inference_mode():
                gen = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
            audio = gen.to(torch.float32).cpu().numpy().squeeze().astype("<f4")
            out.write((json.dumps({"ok": True, "rate": rate, "samples": int(audio.size)}) + "\n").encode())
            out.write(np.ascontiguousarray(audio).tobytes())
        except Exception as e:  # report, keep serving
            out.write((json.dumps({"ok": False, "error": str(e)[:300]}) + "\n").encode())
        out.flush()


if __name__ == "__main__":
    main()
