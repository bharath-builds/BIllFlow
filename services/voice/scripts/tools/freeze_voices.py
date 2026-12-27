"""
Freeze the voices the owner chose (blind, 2026-12-04) as cloning references.

OmniVoice's voice design picks a new speaker on every call. To keep the exact
voice the owner picked, its sample becomes the reference for voice cloning.
The reference audio is the owner-chosen sample; the text is what it says.
Output: voices/omnivoice/<lang>.wav and <lang>.txt (git-ignored: made by a CC BY-NC model).

    .venv/bin/python freeze_voices.py
"""

import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parents[2]
OUT = HERE / "voices" / "omnivoice"
SAMPLES = HERE / "samples" / "out"
# The chosen voice per language, and the sentence used as the reference (two full sentences, clean).
CHOSEN = {"te": "omnivoice:female", "ta": "omnivoice:female", "mr": "omnivoice:female", "bn": "omnivoice:female"}
REF_SENTENCE = "payment"

OUT.mkdir(parents=True, exist_ok=True)
sentences = json.loads((HERE / "samples" / "sentences.json").read_text())
for lang, voice in CHOSEN.items():
    src = SAMPLES / f"{lang}__{voice.replace(':', '-')}__{REF_SENTENCE}.wav"
    shutil.copy(src, OUT / f"{lang}.wav")
    text = next(s["spoken"] for s in sentences[lang] if s["id"] == REF_SENTENCE)
    (OUT / f"{lang}.txt").write_text(text)
    print(lang, src.name, "|", text)
