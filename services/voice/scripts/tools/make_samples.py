"""
Listening comparison: every candidate voice reads the same sentences.

Sentences come from samples/sentences.json, written by
tests/live/voice-sentences.livetest.ts from the app's real replies, already in
spoken form. For each language and voice this writes
samples/out/<lang>__<voice>__<sentence>.wav and a manifest with the measured
synthesis time, audio length and real-time factor (on this machine).

    .venv/bin/python make_samples.py                 # Kokoro + device voices
    .venv-internal/bin/python make_samples.py omnivoice   # internal-only comparison
    .venv-indic/bin/python make_samples.py parler    # Indic Parler-TTS (te, ta, mr, bn)

Nothing here picks the final voice: the owner listens and decides.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parents[2]
SENTENCES = json.loads((HERE / "samples" / "sentences.json").read_text())
OUT = HERE / "samples" / "out"
MANIFEST = OUT / "manifest.json"


def safe(s: str) -> str:
    return s.replace(":", "-").replace("/", "-").replace(" ", "_")


def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"voices": [], "sentences": SENTENCES}


def save(manifest: dict, voice: dict, rows: list[dict]) -> None:
    manifest["sentences"] = SENTENCES
    # A voice can read more than one language (the Mac's Lekha reads Hindi and Marathi): key by both.
    manifest["voices"] = [v for v in manifest["voices"] if (v["id"], v["lang"]) != (voice["id"], voice["lang"])] + [{**voice, "samples": rows}]
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1))


def run(voice: dict, synth) -> None:
    """synth(text) -> (float32 audio, sample rate)."""
    manifest = load_manifest()
    rows = []
    lang = voice["lang"]
    synth(SENTENCES[lang][0]["spoken"])  # warm-up, not timed
    for s in SENTENCES[lang]:
        t = time.perf_counter()
        audio, rate = synth(s["spoken"])
        ms = (time.perf_counter() - t) * 1000
        name = f"{lang}__{safe(voice['id'])}__{s['id']}.wav"
        sf.write(OUT / name, np.clip(audio, -1, 1), rate, subtype="PCM_16")
        dur = len(audio) / rate
        rows.append({"sentence": s["id"], "file": name, "synth_ms": round(ms), "audio_s": round(dur, 2), "rtf": round(ms / 1000 / dur, 3) if dur else None})
        print(f"{voice['id']:28} {lang} {s['id']:8} {ms:6.0f} ms for {dur:4.1f} s", flush=True)
    save(manifest, voice, rows)


def kokoro() -> None:
    from kokoro import KPipeline

    voices = [
        ("hi", "h", "hf_alpha", "female"), ("hi", "h", "hf_beta", "female"), ("hi", "h", "hm_omega", "male"), ("hi", "h", "hm_psi", "male"),
        ("en", "b", "bf_emma", "female"), ("en", "b", "bm_george", "male"),
    ]
    pipes: dict[str, KPipeline] = {}
    for lang, code, name, gender in voices:
        pipes.setdefault(code, KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M"))
        pipe = pipes[code]

        def synth(text: str, pipe=pipe, name=name):
            parts = [np.asarray(a, dtype=np.float32) for _, _, a in pipe(text, voice=name, speed=1.0)]
            return np.concatenate(parts), 24_000

        run({"id": f"kokoro:{name}", "engine": "Kokoro-82M", "lang": lang, "gender": gender, "licence": "Apache-2.0", "production": True}, synth)


def device() -> None:
    """The Mac's own voices: roughly what the browser fallback sounds like on this computer. Baseline only."""
    import tempfile

    voices = [("hi", "Lekha", "female"), ("en", "Isha", "female"), ("en", "Rishi", "male"), ("te", "Geeta", "female"), ("ta", "Vani", "female"), ("bn", "Piya", "female"), ("mr", "Lekha", "female")]
    tmp = Path(tempfile.mkdtemp(prefix="say-"))
    for lang, name, gender in voices:

        def synth(text: str, name=name):
            aiff, wav = tmp / "a.aiff", tmp / "a.wav"
            subprocess.run(["say", "-v", name, "-o", str(aiff), text], check=True)
            subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1", str(aiff), str(wav)], check=True)
            a, r = sf.read(wav, dtype="float32")
            return a, r

        note = "Hindi voice reading Marathi (macOS has no Marathi voice)" if lang == "mr" else ""
        run({"id": f"device:{name}", "engine": "macOS system voice (fallback baseline)", "lang": lang, "gender": gender, "licence": "OS voice (not shipped)", "production": False, "note": note}, synth)


def omnivoice() -> None:
    """OmniVoice (weights CC-BY-NC): internal listening comparison only, never in the product."""
    import torch
    from omnivoice import OmniVoice

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map=device, dtype=torch.float16 if device == "mps" else torch.float32)
    # OmniVoice accepts only these attribute words (omnivoice/utils/voice_design.py); "warm" and "calm" are not among them.
    styles = {"female": "female, middle-aged, low pitch", "male": "male, middle-aged, moderate pitch"}
    for lang in SENTENCES:
        for gender, instruct in styles.items():

            def synth(text: str, instruct=instruct, lang=lang):
                audio = model.generate(text=text, instruct=instruct, language=lang)
                a = audio[0] if isinstance(audio, (list, tuple)) else audio
                a = a.detach().float().cpu().numpy() if hasattr(a, "detach") else np.asarray(a, dtype=np.float32)
                return a.reshape(-1), 24_000

            run({"id": f"omnivoice:{gender}", "engine": "OmniVoice", "lang": lang, "gender": gender, "licence": "CC-BY-NC-4.0 (internal comparison only)", "production": False}, synth)


def parler() -> None:
    """AI4Bharat Indic Parler-TTS (Apache-2.0): a production candidate for te, ta, mr and bn.

    Voices are the speakers its model card recommends per language, steered by a
    plain-language description. Fixed seed, so the samples can be regenerated.
    """
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer

    repo = "ai4bharat/indic-parler-tts"
    dev = os.environ.get("PARLER_DEVICE") or ("mps" if torch.backends.mps.is_available() else "cpu")
    model = ParlerTTSForConditionalGeneration.from_pretrained(repo).to(dev)
    tok = AutoTokenizer.from_pretrained(repo)
    desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    rate = model.config.sampling_rate
    voices = [
        ("te", "Lalitha", "female"), ("te", "Prakash", "male"),
        ("ta", "Jaya", "female"),
        ("mr", "Sunita", "female"), ("mr", "Sanjay", "male"),
        ("bn", "Aditi", "female"), ("bn", "Arjun", "male"),
    ]
    langs = os.environ.get("PARLER_LANGS", "te,ta,mr,bn").split(",")
    for lang, name, gender in voices:
        if lang not in langs:
            continue
        description = f"{name} speaks in a warm, friendly tone at a moderate pace. The recording is very clear and close-sounding, with no background noise."
        d = desc_tok(description, return_tensors="pt").to(dev)

        def synth(text: str, d=d):
            torch.manual_seed(7)
            p = tok(text, return_tensors="pt").to(dev)
            with torch.inference_mode():
                out = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
            return out.float().cpu().numpy().reshape(-1), rate

        run({"id": f"parler:{name}", "engine": "Indic Parler-TTS", "lang": lang, "gender": gender, "licence": "Apache-2.0", "production": True, "note": f"device {dev}"}, synth)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    which = sys.argv[1:] or ["kokoro", "device"]
    for w in which:
        {"kokoro": kokoro, "device": device, "omnivoice": omnivoice, "parler": parler}[w]()
    print("peak RSS MB", round(__import__("psutil").Process(os.getpid()).memory_info().rss / 2**20))
