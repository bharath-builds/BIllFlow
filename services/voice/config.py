"""Shared configuration, constants, and voice metadata for the BillFlow voice service."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
SAMPLES = HERE / "samples" / "out"
REFS = HERE / "voices" / "omnivoice"

IDLE_UNLOAD_S = int(os.environ.get("BILLFLOW_IDLE_UNLOAD_S", "600"))  # 0: never unload
DEMO = os.environ.get("BILLFLOW_DEMO_VOICES") == "1"
OMNI_CREDIT = "Voice: OmniVoice by k2-fsa (CC BY-NC 4.0), used for a non-commercial demo"
# Decoding steps. Measured 2026-12-05 (Whisper read-back of te/ta/mr/bn amounts):
# 12 kept every amount right; 10 broke Bengali "2450" -> "2465" and a Tamil amount.
OMNI_STEPS = int(os.environ.get("BILLFLOW_OMNI_STEPS", "12"))
# torch.compile of the backbone: 1.8-2.0 s -> 1.05-1.6 s for one clause on an M-series Air (2026-12-05),
# and the same speech, seed for seed. The first call compiles (about 16-24 s): /warm pays it, not a reply.
OMNI_COMPILE = os.environ.get("BILLFLOW_OMNI_COMPILE", "1") == "1"

CACHE_SIZE = 128
MAX_STT_S = 30
MAX_STT_BYTES = 2 * 1024 * 1024  # 2 MB cap (30 s of 16 kHz mono 16-bit WAV is ~960 KB)

# A short and a longer line, so the compiled model has seen both lengths before the first real reply.
WARM_TEXT = {
    "hi": ["नमस्ते।"],
    "en": ["Hello."],
    "te": ["నమస్కారం.", "మొత్తం రెండు వేల నాలుగు వందల యాభై రూపాయలు."],
    "ta": ["வணக்கம்.", "மொத்தம் இரண்டாயிரத்து நானூற்று ஐம்பது ரூபாய்."],
    "mr": ["नमस्कार.", "एकूण दोन हजार चारशे पन्नास रुपये."],
    "bn": ["নমস্কার।", "মোট দুই হাজার চারশো পঞ্চাশ টাকা।"],
}

ALLOWED_ORIGIN_REGEX = (
    r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}"
    r"|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$"
)


@dataclass(frozen=True)
class Voice:
    id: str
    engine: str
    lang: str
    label: str
    gender: str
    licence: str
    production: bool  # False: internal listening comparison only (non-commercial licence)
    demo: bool = False  # usable for the hackathon demo when BILLFLOW_DEMO_VOICES=1 (non-commercial)
    credit: str = ""
