"""
Shorter cloning references, in the same voice the owner chose.

OmniVoice runs the reference audio through every decoding step, so a 4.5 s
reference makes every sentence slow. This says one short native-script line in
the frozen voice (voices/omnivoice/<lang>.wav, from freeze_voices.py) at full
quality (32 steps) and saves it as voices/omnivoice/<lang>.short.wav + .txt.
The server prefers the short reference when it exists.

Measured on an M-series MacBook Air (2026-12-05): about 25% faster per sentence.
Check the result by ear, and with check_refs (Whisper) below, before a demo.

    .venv-internal/bin/python shorten_refs.py
    .venv/bin/python shorten_refs.py --check
"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[2]
REFS = HERE / "voices" / "omnivoice"
# Short, native script only (no names), about two seconds each.
LINES = {
    "te": "మొత్తం లక్ష ఇరవై ఐదు వేల రూపాయలు.",
    "ta": "மொத்தம் ஐம்பது ரூபாய்.",
    "mr": "एकूण एक लाख पंचवीस हजार रुपये.",
    "bn": "মোট এক লাখ পঁচিশ হাজার টাকা।",
}


def make() -> None:
    import numpy as np
    import soundfile as sf
    import torch
    from omnivoice import OmniVoice

    torch.manual_seed(0)
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map="mps", dtype=torch.float16)
    for lang, line in LINES.items():
        full = model.create_voice_clone_prompt(str(REFS / f"{lang}.wav"), (REFS / f"{lang}.txt").read_text().strip())
        a = model.generate(text=line, language=lang, voice_clone_prompt=full)[0]
        a = a.detach().float().cpu().numpy().reshape(-1) if hasattr(a, "detach") else np.asarray(a).reshape(-1)
        sf.write(REFS / f"{lang}.short.wav", a, 24_000)
        (REFS / f"{lang}.short.txt").write_text(line)
        print(lang, f"{len(a) / 24_000:.2f} s", line, flush=True)


def check() -> None:
    import mlx_whisper

    for lang, line in LINES.items():
        r = mlx_whisper.transcribe(str(REFS / f"{lang}.short.wav"), path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language=lang, temperature=0.0)
        print(lang, "meant:", line, "| heard:", r["text"].strip())


if __name__ == "__main__":
    check() if "--check" in sys.argv else make()
