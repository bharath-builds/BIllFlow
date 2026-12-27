"""
How fast can Indic Parler-TTS start speaking on this Mac without stuttering?

Parler generates speech at about 0.85x real time on an M5 (fp16, MPS), so if
playback starts at the first streamed chunk, longer replies pause midway. This
measures, for each owner-picked voice and a short, medium and long reply:

  stream    - one streamed generation. `first_ms` is when the first chunk
              arrives; `start_ms` is the earliest playback start that never
              pauses (computed from the measured chunk arrival times).
  sentences - the reply split at sentence ends ('.', '?', '!', '।'), each
              sentence streamed in turn. A pause of up to GAP_S between
              sentences counts as natural; pauses inside a sentence do not.

    .venv-indic/bin/python bench_parler.py [play_seconds]

Writes bench/parler-stream.json.
"""

from __future__ import annotations

import json
import re
import statistics as st
import sys
import time
from pathlib import Path
from threading import Thread

import numpy as np
import torch
from parler_tts import ParlerTTSForConditionalGeneration, ParlerTTSStreamer
from transformers import AutoTokenizer

HERE = Path(__file__).resolve().parents[2]
SENTENCES = json.loads((HERE / "samples" / "sentences.json").read_text())
VOICES = {"te": "Lalitha", "ta": "Jaya", "mr": "Sunita", "bn": "Aditi"}
REPO = "ai4bharat/indic-parler-tts"
PLAY_S = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
GAP_S = 0.3
dev = "mps" if torch.backends.mps.is_available() else "cpu"

t0 = time.perf_counter()
model = ParlerTTSForConditionalGeneration.from_pretrained(REPO, torch_dtype=torch.float16).to(dev)
load_s = time.perf_counter() - t0
tok = AutoTokenizer.from_pretrained(REPO)
desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
rate = model.config.sampling_rate
play_steps = max(1, int(model.audio_encoder.config.frame_rate * PLAY_S))


def stream(name: str, text: str, t_start: float):
    """[(arrival seconds since t_start, chunk seconds)] for one streamed generation."""
    d = desc_tok(f"{name} speaks in a warm, friendly tone at a moderate pace. The recording is very clear and close-sounding, with no background noise.", return_tensors="pt").to(dev)
    p = tok(text, return_tensors="pt").to(dev)
    streamer = ParlerTTSStreamer(model, device=dev, play_steps=play_steps)
    kw = dict(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask, streamer=streamer)
    torch.manual_seed(7)

    def gen():
        with torch.inference_mode():
            model.generate(**kw)

    th = Thread(target=gen)
    th.start()
    chunks = []
    for c in streamer:
        n = np.asarray(c).size
        if n:
            chunks.append((time.perf_counter() - t_start, n / rate))
    th.join()
    return chunks


def no_pause_start(groups: list[list[tuple[float, float]]], gap: float) -> float:
    """Earliest playback start so audio never runs dry inside a group; up to `gap` allowed between groups."""
    start = groups[0][0][0]
    while True:
        t, ok = start, True
        for g in groups:
            for i, (arr, dur) in enumerate(g):
                if arr > t:
                    if i == 0 and arr - t <= gap and g is not groups[0]:
                        t = arr  # natural pause between sentences
                    else:
                        start += arr - t
                        ok = False
                        break
                t += dur
            if not ok:
                break
        if ok:
            return start


def sentences(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"(?<=[.?!।])\s+", text) if p.strip()] or [text]


rows = []
stream("Lalitha", SENTENCES["te"][0]["spoken"], time.perf_counter())  # warm-up
for lang, name in VOICES.items():
    for s in SENTENCES[lang]:
        t = time.perf_counter()
        one = stream(name, s["spoken"], t)
        total = time.perf_counter() - t
        audio = sum(d for _, d in one)
        r = {"lang": lang, "voice": name, "sentence": s["id"], "audio_s": round(audio, 2), "gen_s": round(total, 2),
             "first_ms": round(one[0][0] * 1000), "start_ms": round(no_pause_start([one], 0) * 1000)}
        parts = sentences(s["spoken"])
        if len(parts) > 1:
            t = time.perf_counter()
            groups = [stream(name, p, t) for p in parts]
            r["sentences"] = len(parts)
            r["split_start_ms"] = round(no_pause_start(groups, GAP_S) * 1000)
        rows.append(r)
        print(json.dumps(r, ensure_ascii=False), flush=True)


def best(r):
    return min(r["start_ms"], r.get("split_start_ms", r["start_ms"]))


summary = {
    "first_ms_p50": round(st.median(r["first_ms"] for r in rows)),
    "start_ms_p50": round(st.median(best(r) for r in rows)),
    "start_ms_max": max(best(r) for r in rows),
    "under_2s": f"{sum(best(r) <= 2000 for r in rows)}/{len(rows)}",
    "rtf_p50": round(st.median(r["gen_s"] / r["audio_s"] for r in rows), 2),
}
out = {"device": dev, "dtype": "fp16", "play_s": PLAY_S, "gap_s": GAP_S, "load_s": round(load_s, 1), "summary": summary, "rows": rows}
try:
    out["mps_mb"] = round(torch.mps.driver_allocated_memory() / 2**20)
except Exception:
    pass
(HERE / "bench" / "parler-stream.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(json.dumps({"summary": summary, "mps_mb": out.get("mps_mb")}), flush=True)
