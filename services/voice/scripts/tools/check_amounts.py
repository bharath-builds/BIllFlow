"""
Do the candidate voices say the amounts right?

Each sample in samples/out/manifest.json is transcribed back with Whisper
large-v3-turbo. The transcript is saved next to the sample in the manifest
(`heard`), so a person can compare it with what was meant while listening.

This is a machine check, not a listening score. A recogniser can mishear a
correct voice, so a mismatch is a prompt to listen closely, not a verdict.
Only the owner's listening decides.

    .venv/bin/python check_amounts.py
"""

import json
from pathlib import Path

import mlx_whisper

HERE = Path(__file__).resolve().parents[2]
MANIFEST = HERE / "samples" / "out" / "manifest.json"
MODEL = "mlx-community/whisper-large-v3-turbo"


def main() -> None:
    m = json.loads(MANIFEST.read_text())
    for v in m["voices"]:
        for s in v["samples"]:
            if s.get("heard_by") == MODEL:
                continue
            r = mlx_whisper.transcribe(str(HERE / "samples" / "out" / s["file"]), path_or_hf_repo=MODEL, language=v["lang"], temperature=0.0)
            s["heard"] = r["text"].strip()
            s["heard_by"] = MODEL
            print(f"{v['id']:24} {v['lang']} {s['sentence']:8} {s['heard']}", flush=True)
        MANIFEST.write_text(json.dumps(m, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
