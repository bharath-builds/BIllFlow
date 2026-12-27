"""
Time to first audio as the app hears it.

The app (src/voice/naturalVoice.ts) cuts a reply into pieces: at sentence ends,
plus commas for slow engines; pieces under 10 characters join the next. It
requests one piece at a time and plays each as soon as it arrives. This
replays that for every sample sentence and reports:

  first_ms  - reply sent until the first piece can play
  gap_ms    - longest silence between two pieces (the next one was not ready)

Kokoro (hi, en) is timed through the running voice service, as the app calls
it. Indic Parler-TTS (te, ta, mr, bn) is timed in this process (fp16, MPS)
with whole-piece generation, because the service does not serve it yet.

    .venv-indic/bin/python bench_pieces.py

Writes bench/first-audio.json.
"""

from __future__ import annotations

import json
import re
import statistics as st
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parents[2]
SENTENCES = json.loads((HERE / "samples" / "sentences.json").read_text())
SERVICE = "http://127.0.0.1:8765"
SENTENCE_END = re.compile(r"(?<=[.!?।॥])\s+")
CLAUSE_END = re.compile(r"(?<=[,;:])\s+")
MIN_PIECE = 10


def pieces(text: str, clauses: bool) -> list[str]:
    parts = [c.strip() for s in SENTENCE_END.split(text) for c in (CLAUSE_END.split(s) if clauses else [s])]
    out: list[str] = []
    for p in filter(None, parts):
        if out and len(out[-1]) < MIN_PIECE:
            out[-1] = f"{out[-1]} {p}"
        else:
            out.append(p)
    return out


def replay(make, text: str, clauses: bool) -> dict:
    """make(piece) -> audio seconds. Pieces are made one after another; each plays when ready."""
    t0 = time.perf_counter()
    play_end, first, gap = None, None, 0.0
    ps = pieces(text, clauses)
    for p in ps:
        dur = make(p)
        ready = time.perf_counter() - t0
        if first is None:
            first, play_end = ready, ready
        elif ready > play_end:
            gap = max(gap, ready - play_end)
            play_end = ready
        play_end += dur
    return {"pieces": len(ps), "first_ms": round(first * 1000), "gap_ms": round(gap * 1000)}


def kokoro(lang: str, voice: str):
    def make(text: str) -> float:
        body = json.dumps({"text": text, "lang": lang, "voice": voice}).encode()
        req = urllib.request.Request(f"{SERVICE}/synth", data=body, headers={"Content-Type": "application/json"})
        b = urllib.request.urlopen(req, timeout=120).read()
        return (len(b) - 44) / 2 / 24_000

    return make


def parler_maker():
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer

    repo = "ai4bharat/indic-parler-tts"
    dev = "mps" if torch.backends.mps.is_available() else "cpu"
    model = ParlerTTSForConditionalGeneration.from_pretrained(repo, torch_dtype=torch.float16).to(dev)
    tok = AutoTokenizer.from_pretrained(repo)
    desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    rate = model.config.sampling_rate

    def for_voice(name: str):
        d = desc_tok(f"{name} speaks in a warm, friendly tone at a moderate pace. The recording is very clear and close-sounding, with no background noise.", return_tensors="pt").to(dev)

        def make(text: str) -> float:
            p = tok(text, return_tensors="pt").to(dev)
            torch.manual_seed(7)
            with torch.inference_mode():
                out = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
            return out.numel() / rate

        return make

    return for_voice


rows = []
for lang, voice in (("hi", "kokoro:hf_alpha"), ("en", "kokoro:bf_emma")):
    make = kokoro(lang, voice)
    make(SENTENCES[lang][0]["spoken"])  # warm
    for s in SENTENCES[lang]:
        rows.append({"lang": lang, "voice": voice, "sentence": s["id"], **replay(make, s["spoken"], clauses=False)})
        print(json.dumps(rows[-1], ensure_ascii=False), flush=True)

for_voice = parler_maker()
for lang, name in (("te", "Lalitha"), ("ta", "Jaya"), ("mr", "Sunita"), ("bn", "Aditi")):
    make = for_voice(name)
    make(SENTENCES[lang][0]["spoken"])  # warm
    for s in SENTENCES[lang]:
        rows.append({"lang": lang, "voice": f"parler:{name}", "sentence": s["id"], **replay(make, s["spoken"], clauses=True)})
        print(json.dumps(rows[-1], ensure_ascii=False), flush=True)

summary = {}
for lang in ("hi", "en", "te", "ta", "mr", "bn"):
    r = [x for x in rows if x["lang"] == lang]
    summary[lang] = {
        "first_ms_p50": round(st.median(x["first_ms"] for x in r)),
        "first_ms_max": max(x["first_ms"] for x in r),
        "gap_ms_max": max(x["gap_ms"] for x in r),
    }
(HERE / "bench" / "first-audio.json").write_text(json.dumps({"summary": summary, "rows": rows}, ensure_ascii=False, indent=1))
print(json.dumps(summary), flush=True)
