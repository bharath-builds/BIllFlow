"""
BillFlow local voice service: text-to-speech, and speech-to-text for Indian
languages, on this computer.

Optional. The app works without it (the device's own voice is the fallback).
Listens on 127.0.0.1 only. Nothing leaves the machine.

    .venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765

Endpoints
    GET  /health                 {"ok": true, "engines": {...}}
    GET  /voices?lang=hi         voices for a language, with licence
                                 Telugu: Indic Parler-TTS "Lalitha" (Apache-2.0), run in .venv-indic
                                 by parler_worker.py; OmniVoice stays available as the demo voice
    POST /synth                  {"text", "lang", "voice", "rate"} -> audio/wav (24 kHz mono, 16-bit)
    POST /warm                   {"lang", "voice"}: load the model now (the app calls it when natural voice is on)
    POST /stt?lang=te            body: audio/wav (16 kHz mono) -> {"text", "ms", "engine"}
                                 IndicConformer 600M (AI4Bharat, MIT); hi, te, ta, mr, bn. Needs onnxruntime.
    POST /stt/warm?lang=te       load the speech model now, so the first sentence is not a cold start
    GET  /samples/manifest.json  listening comparison (developer page)
    GET  /samples/<file>.wav

Text must already be in spoken form (numbers as words): the app does that
with voice/spoken.ts, so every engine reads the same words.

Demo voices: with BILLFLOW_DEMO_VOICES=1 (and run from .venv-internal, which
has OmniVoice), Telugu, Tamil, Marathi and Bengali get the OmniVoice voice the
owner chose. OmniVoice weights are CC BY-NC 4.0: hackathon / demo use only,
never a commercial release. Credit: OmniVoice by k2-fsa.

    BILLFLOW_DEMO_VOICES=1 .venv-internal/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765

Memory: models load on first use and unload after IDLE_UNLOAD_S without a
request, so a 16 GB laptop is not holding a voice model all day. Set
BILLFLOW_IDLE_UNLOAD_S=0 to keep them loaded (a live demo, where a pause must
not turn the next reply into a cold start).
"""

from __future__ import annotations

import io
import os
from collections import OrderedDict
import threading
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

HERE = Path(__file__).resolve().parent
SAMPLES = HERE / "samples" / "out"
IDLE_UNLOAD_S = int(os.environ.get("BILLFLOW_IDLE_UNLOAD_S", "600"))  # 0: never unload

# Telemetry off: nothing to report, and FastAPI 0.165's hook crashes with the installed opentelemetry.
app = FastAPI(title="BillFlow voice", docs_url=None, redoc_url=None, telemetry={"tracing": False, "metrics": False, "logs": False, "operation_spans": False})
# Only the app on this computer (dev and preview ports) may call the service, also when it was opened
# by this computer's network address (vite --host prints one). The service itself listens on 127.0.0.1 only.
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=["X-Synth-Ms", "X-Audio-S", "X-Cache"],
    # Chrome asks before a page opened by network address reaches 127.0.0.1 (Private Network Access).
    allow_private_network=True,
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


class Kokoro:
    """Kokoro-82M (Apache-2.0). Hindi and English voices; no Telugu, Tamil, Marathi or Bengali."""

    id = "kokoro"
    licence = "Apache-2.0"
    rate = 24_000
    # Kokoro language codes: 'h' Hindi, 'b' British English (closest to Indian English of what it has).
    LANG = {"hi": "h", "en": "b"}
    VOICES = [
        Voice("kokoro:hf_alpha", "kokoro", "hi", "Kokoro · Alpha (hi, female)", "female", "Apache-2.0", True),
        Voice("kokoro:hf_beta", "kokoro", "hi", "Kokoro · Beta (hi, female)", "female", "Apache-2.0", True),
        Voice("kokoro:hm_omega", "kokoro", "hi", "Kokoro · Omega (hi, male)", "male", "Apache-2.0", True),
        Voice("kokoro:hm_psi", "kokoro", "hi", "Kokoro · Psi (hi, male)", "male", "Apache-2.0", True),
        Voice("kokoro:bf_emma", "kokoro", "en", "Kokoro · Emma (en-GB, female)", "female", "Apache-2.0", True),
        Voice("kokoro:bm_george", "kokoro", "en", "Kokoro · George (en-GB, male)", "male", "Apache-2.0", True),
    ]

    def __init__(self) -> None:
        self._pipes: dict[str, object] = {}
        self._lock = threading.Lock()
        self.last_used = 0.0

    @property
    def loaded(self) -> bool:
        return bool(self._pipes)

    def _pipe(self, lang: str):
        from kokoro import KPipeline  # imported lazily: torch is heavy

        code = self.LANG[lang]
        if code not in self._pipes:
            self._pipes[code] = KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M")
        return self._pipes[code]

    def synth(self, text: str, lang: str, voice: str, speed: float) -> np.ndarray:
        if lang not in self.LANG:
            raise HTTPException(400, f"Kokoro has no {lang} voice")
        with self._lock:
            self.last_used = time.time()
            pipe = self._pipe(lang)
            parts = [np.asarray(a, dtype=np.float32) for _, _, a in pipe(text, voice=voice, speed=speed)]
        return np.concatenate(parts) if parts else np.zeros(0, dtype=np.float32)

    def unload(self) -> None:
        with self._lock:
            self._pipes.clear()


DEMO = os.environ.get("BILLFLOW_DEMO_VOICES") == "1"
REFS = HERE / "voices" / "omnivoice"
OMNI_CREDIT = "Voice: OmniVoice by k2-fsa (CC BY-NC 4.0), used for a non-commercial demo"
# Decoding steps. Measured 2026-12-05 (Whisper read-back of te/ta/mr/bn amounts):
# 12 kept every amount right; 10 broke Bengali "2450" -> "2465" and a Tamil amount.
OMNI_STEPS = int(os.environ.get("BILLFLOW_OMNI_STEPS", "12"))
# torch.compile of the backbone: 1.8-2.0 s -> 1.05-1.6 s for one clause on an M-series Air (2026-12-05),
# and the same speech, seed for seed. The first call compiles (about 16-24 s): /warm pays it, not a reply.
OMNI_COMPILE = os.environ.get("BILLFLOW_OMNI_COMPILE", "1") == "1"


class OmniVoiceTts:
    """
    OmniVoice (k2-fsa). Weights CC BY-NC 4.0: demo only. The owner picked, blind,
    the "female" sample for te/ta/mr/bn. Voice design would pick a new speaker on
    every call, so the chosen sample is the reference for voice cloning, and
    every sentence comes out in that same voice. References: voices/omnivoice/<lang>.wav + .txt
    (made by freeze_voices.py from the samples the owner chose).
    """

    id = "omnivoice"
    licence = "CC-BY-NC-4.0"
    rate = 24_000
    CREDIT = OMNI_CREDIT
    VOICES = [
        Voice("omnivoice:female", "omnivoice", lang, f"OmniVoice · female ({lang})", "female", "CC-BY-NC-4.0", False, True, OMNI_CREDIT)
        for lang in ("te", "ta", "mr", "bn")
    ]

    def __init__(self) -> None:
        self._model = None
        self.compiled = False
        self._prompts: dict[str, object] = {}
        self._lock = threading.Lock()
        self.last_used = 0.0

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def _load(self):
        if self._model is None:
            import torch
            from omnivoice import OmniVoice

            device = "mps" if torch.backends.mps.is_available() else "cpu"
            self._model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map=device, dtype=torch.float16 if device == "mps" else torch.float32)
            self.compiled = False
            if OMNI_COMPILE:
                self._model.llm = torch.compile(self._model.llm, dynamic=True)
                self.compiled = True
        return self._model

    def _uncompile(self) -> None:
        """Compiling failed on this machine: keep going with the plain model."""
        llm = self._model.llm
        self._model.llm = getattr(llm, "_orig_mod", llm)
        self.compiled = False

    @staticmethod
    def _ref(lang: str) -> Path:
        # The short reference (shorten_refs.py) makes every step cheaper; fall back to the full one.
        short = REFS / f"{lang}.short.wav"
        return short if short.exists() else REFS / f"{lang}.wav"

    def synth(self, text: str, lang: str, voice: str, speed: float) -> np.ndarray:
        from omnivoice.models.omnivoice import OmniVoiceGenerationConfig

        ref = self._ref(lang)
        if not ref.exists():
            raise HTTPException(503, f"no reference voice for {lang}: run freeze_voices.py")
        with self._lock:
            self.last_used = time.time()
            model = self._load()
            if lang not in self._prompts:
                self._prompts[lang] = model.create_voice_clone_prompt(str(ref), ref.with_suffix(".txt").read_text().strip())
            args = dict(
                text=text, language=lang, voice_clone_prompt=self._prompts[lang], speed=speed,
                generation_config=OmniVoiceGenerationConfig(num_step=OMNI_STEPS),
            )
            try:
                out = model.generate(**args)
            except Exception:
                if not self.compiled:
                    raise
                self._uncompile()
                out = model.generate(**args)
        a = out[0] if isinstance(out, (list, tuple)) else out
        a = a.detach().float().cpu().numpy() if hasattr(a, "detach") else np.asarray(a, dtype=np.float32)
        return a.reshape(-1)

    def unload(self) -> None:
        with self._lock:
            self._model = None
            self._prompts.clear()


class ParlerTts:
    """
    AI4Bharat Indic Parler-TTS (Apache-2.0): Telugu voice Lalitha, the owner's
    blind-listening pick (2026-12-05), commercial licence. Parler needs its own
    environment (.venv-indic), so it runs in parler_worker.py as a child process.
    Slower than OmniVoice: about 1.3-2.6 s before a short piece is ready on an M5.
    """

    id = "parler"
    licence = "Apache-2.0"
    PYTHON = HERE / ".venv-indic" / "bin" / "python"
    VOICES = [
        Voice("parler:Lalitha", "parler", "te", "Indic Parler-TTS · Lalitha (te, female)", "female", "Apache-2.0", True),
    ]
    LANGS = {"te"}

    def __init__(self) -> None:
        self._proc = None
        self._lock = threading.Lock()
        self.last_used = 0.0
        self.rate = 44_100

    @classmethod
    def available(cls) -> bool:
        return cls.PYTHON.exists()

    @property
    def loaded(self) -> bool:
        return self._proc is not None and self._proc.poll() is None

    def _worker(self):
        import subprocess

        if not self.loaded:
            env = {**os.environ, "HF_HUB_OFFLINE": os.environ.get("HF_HUB_OFFLINE", "1")}
            self._proc = subprocess.Popen(
                [str(self.PYTHON), str(HERE / "parler_worker.py")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, env=env, cwd=str(HERE)
            )
        return self._proc

    def synth(self, text: str, lang: str, voice: str, speed: float) -> np.ndarray:
        import json

        if lang not in self.LANGS:
            raise HTTPException(400, f"Parler voice {voice} is not for {lang}")
        with self._lock:
            self.last_used = time.time()
            proc = self._worker()
            try:
                proc.stdin.write((json.dumps({"text": text, "name": voice}, ensure_ascii=False) + "\n").encode())
                proc.stdin.flush()
                head = json.loads(proc.stdout.readline() or b"{}")
                if not head.get("ok"):
                    raise HTTPException(500, f"Parler: {head.get('error', 'worker stopped')}")
                self.rate = int(head["rate"])
                raw = proc.stdout.read(int(head["samples"]) * 4)
            except (BrokenPipeError, ValueError) as e:
                self._kill()
                raise HTTPException(500, "Parler worker stopped") from e
        return np.frombuffer(raw, dtype="<f4").astype(np.float32)

    def _kill(self) -> None:
        if self._proc is not None:
            self._proc.kill()
            self._proc = None

    def unload(self) -> None:
        with self._lock:
            self._kill()


ENGINES: dict[str, object] = {"kokoro": Kokoro()}
if DEMO:
    ENGINES["omnivoice"] = OmniVoiceTts()
if ParlerTts.available():
    ENGINES["parler"] = ParlerTts()


class IndicConformerStt:
    """
    AI4Bharat IndicConformer 600M multilingual (MIT model card; check the
    training-data terms before a commercial release). ONNX graphs on CPU via
    onnxruntime. Measured on the 120-command script (synthetic speech, Apple M5):
    Telugu 19/20 commands understood vs 8/20 for Whisper large-v3-turbo, about
    55 ms per sentence. CTC decoding: same accuracy as RNNT there, a little faster.
    """

    id = "indic-conformer"
    licence = "MIT"
    REPO = "ai4bharat/indic-conformer-600m-multilingual"
    LANGS = {"hi", "te", "ta", "mr", "bn"}
    RATE = 16_000

    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()
        self.last_used = 0.0

    @property
    def loaded(self) -> bool:
        return self._model is not None

    @staticmethod
    def available() -> bool:
        import importlib.util

        return all(importlib.util.find_spec(m) is not None for m in ("onnxruntime", "transformers", "torch"))

    def _load(self):
        if self._model is None:
            import torch
            from transformers import AutoModel  # imported lazily: torch is heavy

            # The upstream loader starts an ONNX thread pool for every RNNT
            # language head. This service uses CTC only: release the unused
            # sessions so live previews do not compete with dozens of idle pools.
            torch.set_num_threads(2)
            self._model = AutoModel.from_pretrained(self.REPO, trust_remote_code=True)
            self._model.eval()
            self._model.models = {name: self._model.models[name] for name in ("preprocessor", "encoder", "ctc_decoder")}
        return self._model

    def transcribe(self, audio: np.ndarray, lang: str) -> str:
        import torch

        with self._lock:
            self.last_used = time.time()
            model = self._load()
            with torch.inference_mode():
                text = model(torch.from_numpy(audio).unsqueeze(0), lang, "ctc")
        return str(text).strip()

    def unload(self) -> None:
        with self._lock:
            self._model = None


STT = IndicConformerStt()


def all_voices() -> list[Voice]:
    return [v for e in ENGINES.values() for v in e.VOICES]


def _reaper() -> None:
    import gc

    while True:
        time.sleep(60)
        for e in [*ENGINES.values(), STT]:
            if IDLE_UNLOAD_S > 0 and e.loaded and time.time() - e.last_used > IDLE_UNLOAD_S:
                e.unload()
                gc.collect()


threading.Thread(target=_reaper, daemon=True).start()


class SynthRequest(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    lang: str = Field(pattern="^(hi|te|ta|mr|bn|en)$")
    voice: str
    rate: float = Field(default=1.0, ge=0.6, le=1.4)


def wav_bytes(audio: np.ndarray, rate: int) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, np.clip(audio, -1, 1), rate, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@app.get("/health")
def health() -> dict:
    stt = {"engine": STT.id, "langs": sorted(STT.LANGS), "loaded": STT.loaded, "licence": STT.licence} if STT.available() else None
    return {"ok": True, "demo": DEMO, "engines": {k: {"loaded": e.loaded, "licence": e.licence} for k, e in ENGINES.items()}, "stt": stt}


def usable(v: Voice) -> bool:
    return v.production or (DEMO and v.demo)


@app.get("/voices")
def voices(lang: str | None = None) -> list[dict]:
    return [v.__dict__ for v in all_voices() if (lang is None or v.lang == lang) and usable(v)]


# Recent phrases ("UPI received", "bill saved") come back instantly the second time.
_cache: OrderedDict[tuple, tuple[bytes, float]] = OrderedDict()
_cache_lock = threading.Lock()
CACHE_SIZE = 128


class WarmRequest(BaseModel):
    lang: str = Field(pattern="^(hi|te|ta|mr|bn|en)$")
    voice: str


# A short and a longer line, so the compiled model has seen both lengths before the first real reply.
WARM_TEXT = {
    "hi": ["नमस्ते।"],
    "en": ["Hello."],
    "te": ["నమస్కారం.", "మొత్తం రెండు వేల నాలుగు వందల యాభై రూపాయలు."],
    "ta": ["வணக்கம்.", "மொத்தம் இரண்டாயிரத்து நானூற்று ஐம்பது ரூபாய்."],
    "mr": ["नमस्कार.", "एकूण दोन हजार चारशे पन्नास रुपये."],
    "bn": ["নমস্কার।", "মোট দুই হাজার চারশো পঞ্চাশ টাকা।"],
}


@app.post("/warm")
def warm(req: WarmRequest) -> dict:
    """Load the model and the voice now, so the first real reply is not a cold start."""
    v = next((x for x in all_voices() if x.id == req.voice and x.lang == req.lang), None)
    if v is None or not usable(v):
        raise HTTPException(404, "unknown voice")
    engine, name = req.voice.split(":", 1)
    t = time.perf_counter()
    for line in WARM_TEXT[req.lang]:
        ENGINES[engine].synth(line, req.lang, name, 1.0)
    return {"ok": True, "ms": round((time.perf_counter() - t) * 1000), "compiled": getattr(ENGINES[engine], "compiled", False)}


@app.post("/synth")
def synth(req: SynthRequest) -> Response:
    if any(ch.isdigit() for ch in req.text):
        # The app converts numbers to words first; a digit here means it did not.
        raise HTTPException(400, "text must be in spoken form (no digits)")
    v = next((x for x in all_voices() if x.id == req.voice and x.lang == req.lang), None)
    if v is None or not usable(v):
        raise HTTPException(404, "unknown voice")
    key = (req.voice, req.lang, req.text, req.rate)
    with _cache_lock:
        hit = _cache.get(key)
        if hit:
            _cache.move_to_end(key)
    if hit:
        return Response(hit[0], media_type="audio/wav", headers={"X-Synth-Ms": "0", "X-Audio-S": f"{hit[1]:.2f}", "X-Cache": "hit"})
    engine, name = req.voice.split(":", 1)
    t = time.perf_counter()
    audio = ENGINES[engine].synth(req.text, req.lang, name, req.rate)
    ms = (time.perf_counter() - t) * 1000
    wav, secs = wav_bytes(audio, ENGINES[engine].rate), len(audio) / ENGINES[engine].rate
    with _cache_lock:
        _cache[key] = (wav, secs)
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
    return Response(wav, media_type="audio/wav", headers={"X-Synth-Ms": f"{ms:.0f}", "X-Audio-S": f"{secs:.2f}"})


@app.get("/samples/manifest.json")
def manifest() -> FileResponse:
    f = SAMPLES / "manifest.json"
    if not f.exists():
        raise HTTPException(404, "no samples yet: run make_samples.py")
    return FileResponse(f)


@app.get("/samples/{name}")
def sample(name: str) -> FileResponse:
    f = (SAMPLES / name).resolve()
    if f.parent != SAMPLES.resolve() or f.suffix != ".wav" or not f.exists():
        raise HTTPException(404)
    return FileResponse(f, media_type="audio/wav")


MAX_STT_S = 30


def _stt_lang(lang: str) -> str:
    if lang not in IndicConformerStt.LANGS:
        raise HTTPException(400, f"no speech recognition for {lang} here")
    if not STT.available():
        raise HTTPException(503, "speech recognition needs onnxruntime in this environment")
    return lang


@app.post("/stt")
async def stt(request: Request, lang: str = Query(pattern="^(hi|te|ta|mr|bn)$")) -> dict:
    """One sentence of 16 kHz mono WAV in, its text out. The audio is not kept."""
    _stt_lang(lang)
    body = await request.body()
    if not body:
        raise HTTPException(400, "no audio")
    try:
        audio, rate = sf.read(io.BytesIO(body), dtype="float32")
    except Exception as e:  # not a readable WAV
        raise HTTPException(400, "audio must be WAV") from e
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if rate != STT.RATE:
        # The app sends 16 kHz; anything else is resampled linearly (enough for speech).
        n = int(round(len(audio) * STT.RATE / rate))
        audio = np.interp(np.linspace(0, len(audio), n, endpoint=False), np.arange(len(audio)), audio).astype(np.float32)
    if len(audio) > MAX_STT_S * STT.RATE:
        raise HTTPException(413, f"at most {MAX_STT_S} s of audio")
    t = time.perf_counter()
    text = STT.transcribe(np.ascontiguousarray(audio), lang)
    return {"text": text, "ms": round((time.perf_counter() - t) * 1000), "engine": STT.id}


@app.post("/stt/warm")
def stt_warm(lang: str = Query(pattern="^(hi|te|ta|mr|bn)$")) -> dict:
    """Load the speech model and run it once on silence."""
    _stt_lang(lang)
    t = time.perf_counter()
    STT.transcribe(np.zeros(STT.RATE // 2, dtype=np.float32), lang)
    return {"ok": True, "ms": round((time.perf_counter() - t) * 1000)}
