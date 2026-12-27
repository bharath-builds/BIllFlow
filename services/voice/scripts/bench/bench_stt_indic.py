"""
Speech-to-text benchmark with AI4Bharat IndicConformer 600M (MIT).

Same audio and report shape as bench_stt.py: each command in
tests/fixtures/human-speech/commands.json is spoken by this Mac's built-in
voice (`say`), converted to 16 kHz mono and transcribed. SYNTHETIC speech; see
the note in bench_stt.py.

IndicConformer covers the 22 scheduled Indian languages, not English, so the
English rows are left out of the report (listed under "unsupported") rather
than scored as misses or filled by another model.

The model ships as ONNX graphs run by onnxruntime, with a TorchScript feature
extractor; its loader picks CUDA or else CPU. On Apple silicon that means the
CPU execution provider (MPS does not apply to ONNX graphs). The CoreML provider
was tried for the encoder and was slower than CPU, so CPU is used.

Each decoding (CTC, RNNT) runs in its own process so that load time and peak
memory are not shared between them. Writes
services/voice/bench/stt-indic-conformer-600m-<decoding>.json; then run
tests/live/stt-intent.livetest.ts to score.

    .venv/bin/python bench_stt_indic.py            # both decodings
    .venv/bin/python bench_stt_indic.py ctc        # one
"""

import json
import os
import resource
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REPO = "ai4bharat/indic-conformer-600m-multilingual"
LANGS = {"hi", "te", "ta", "mr", "bn"}
HERE = Path(__file__).resolve().parents[2]


def worker(decoding: str, wav_dir: Path, cmds_path: Path, machine: str, voices: dict) -> None:
    """Runs in a fresh process: only torch, onnxruntime and the model are loaded."""
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    import psutil
    import soundfile as sf
    import torch
    from transformers import AutoModel

    proc = psutil.Process(os.getpid())
    cmds = json.loads(cmds_path.read_text())["commands"]
    run = [c for c in cmds if c["lang"] in LANGS]
    skipped = sorted({c["lang"] for c in cmds} - LANGS)

    def load(c):
        wav, sr = sf.read(str(wav_dir / f"{c['id']}.wav"), dtype="float32")
        assert sr == 16000
        return torch.from_numpy(wav).unsqueeze(0), len(wav) / sr

    peak = proc.memory_info().rss
    # Warm-up: loading the weights plus the first transcription, timed together
    # as in bench_stt.py.
    t0 = time.perf_counter()
    model = AutoModel.from_pretrained(REPO, trust_remote_code=True)
    model.eval()
    first, _ = load(run[0])
    with torch.inference_mode():
        model(first, run[0]["lang"], decoding)
    load_ms = (time.perf_counter() - t0) * 1000
    providers = model.models["encoder"].get_providers()
    peak = max(peak, proc.memory_info().rss)

    rows = []
    for c in run:
        wav, audio_s = load(c)
        t = time.perf_counter()
        with torch.inference_mode():
            text = model(wav, c["lang"], decoding)
        ms = (time.perf_counter() - t) * 1000
        peak = max(peak, proc.memory_info().rss)
        rows.append({"id": c["id"], "lang": c["lang"], "said": c["text"], "intent": c["intent"], "heard": text.strip(), "ms": round(ms), "audio_s": round(audio_s, 2)})
        print(f"indic-{decoding:4} {c['id']:6} {ms:7.0f} ms  {text.strip()}", flush=True)

    report = {
        "model": f"{REPO} ({decoding})",
        "decoding": decoding,
        "synthetic": True,
        "voices": voices,
        "machine": machine,
        "device": f"cpu (onnxruntime {providers[0]})",
        "unsupported": {lang: "not supported by the model" for lang in skipped},
        "load_ms": round(load_ms),
        "peak_rss_mb": round(peak / 2**20),
        # macOS reports ru_maxrss in bytes: the true process high-water mark.
        "max_rss_mb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20),
        "rows": rows,
    }
    out = HERE / "bench" / f"stt-indic-conformer-600m-{decoding}.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1))
    print(f"wrote {out}")


def main(decodings: list[str]) -> None:
    # bench_stt imports mlx_whisper, so it is used only here in the parent; the
    # workers stay free of it and their memory is the model's alone.
    from bench_stt import COMMANDS, OUT, VOICES, machine, synth

    OUT.mkdir(exist_ok=True)
    cmds = json.loads(COMMANDS.read_text())["commands"]
    tmp = Path(tempfile.mkdtemp(prefix="stt-bench-indic-"))
    for c in cmds:
        if c["lang"] in LANGS:
            synth(c["text"], VOICES[c["lang"]], tmp / f"{c['id']}.wav")
    for d in decodings:
        subprocess.run([sys.executable, __file__, "--worker", d, str(tmp), str(COMMANDS), machine(), json.dumps(VOICES)], check=True)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--worker":
        _, _, dec, wav_dir, cmds_path, mach, voices = sys.argv
        worker(dec, Path(wav_dir), Path(cmds_path), mach, json.loads(voices))
    else:
        main(sys.argv[1:] or ["ctc", "rnnt"])
