"""
BillFlow local voice service: text-to-speech, and speech-to-text for Indian
languages, on this computer.

Optional. The app works without it (the device's own voice is the fallback).
Listens on 127.0.0.1 only. Nothing leaves the machine.

    .venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765

Endpoints
    GET  /health                 {"ok": true, "engines": {...}}
    GET  /voices?lang=hi         voices for a language, with licence
    POST /synth                  {"text", "lang", "voice", "rate"} -> audio/wav (24 kHz mono, 16-bit)
    POST /warm                   {"lang", "voice"}: load the model now
    POST /stt?lang=te            body: audio/wav (16 kHz mono) -> {"text", "ms", "engine"}
    POST /stt/warm?lang=te       load the speech model now
    GET  /samples/manifest.json  listening comparison (developer page)
    GET  /samples/<file>.wav

Demo voices: with BILLFLOW_DEMO_VOICES=1 (and run from .venv-internal, which
has OmniVoice), Telugu, Tamil, Marathi and Bengali get the OmniVoice voice
(CC BY-NC 4.0: hackathon / demo use only, never a commercial release).
"""

from __future__ import annotations

import gc
import io
import threading
import time
from collections import OrderedDict

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from config import ALLOWED_ORIGIN_REGEX, CACHE_SIZE, DEMO, IDLE_UNLOAD_S, MAX_STT_BYTES, MAX_STT_S, SAMPLES, WARM_TEXT, Voice
from engines import IndicConformerStt, Kokoro, OmniVoiceTts, ParlerTts

# Telemetry off: nothing to report, and FastAPI 0.165's hook crashes with the installed opentelemetry.
app = FastAPI(
    title="BillFlow voice",
    docs_url=None,
    redoc_url=None,
    telemetry={"tracing": False, "metrics": False, "logs": False, "operation_spans": False},
)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=ALLOWED_ORIGIN_REGEX,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=["X-Synth-Ms", "X-Audio-S", "X-Cache"],
    allow_private_network=True,
)

ENGINES: dict[str, object] = {"kokoro": Kokoro()}
if DEMO:
    ENGINES["omnivoice"] = OmniVoiceTts()
if ParlerTts.available():
    ENGINES["parler"] = ParlerTts()

STT = IndicConformerStt()

# Recent phrases ("UPI received", "bill saved") come back instantly the second time.
_cache: OrderedDict[tuple, tuple[bytes, float]] = OrderedDict()
_cache_lock = threading.Lock()


def all_voices() -> list[Voice]:
    return [v for e in ENGINES.values() for v in e.VOICES]


def usable(v: Voice) -> bool:
    return v.production or (DEMO and v.demo)


def wav_bytes(audio: np.ndarray, rate: int) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, np.clip(audio, -1, 1), rate, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def _reaper() -> None:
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


class WarmRequest(BaseModel):
    lang: str = Field(pattern="^(hi|te|ta|mr|bn|en)$")
    voice: str


@app.get("/health")
def health() -> dict:
    stt = {"engine": STT.id, "langs": sorted(STT.LANGS), "loaded": STT.loaded, "licence": STT.licence} if STT.available() else None
    return {"ok": True, "demo": DEMO, "engines": {k: {"loaded": e.loaded, "licence": e.licence} for k, e in ENGINES.items()}, "stt": stt}


@app.get("/voices")
def voices(lang: str | None = None) -> list[dict]:
    return [v.__dict__ for v in all_voices() if (lang is None or v.lang == lang) and usable(v)]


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
        raise HTTPException(404, "no samples yet: run scripts/tools/make_samples.py")
    return FileResponse(f)


@app.get("/samples/{name}")
def sample(name: str) -> FileResponse:
    f = (SAMPLES / name).resolve()
    if f.parent != SAMPLES.resolve() or f.suffix != ".wav" or not f.exists():
        raise HTTPException(404)
    return FileResponse(f, media_type="audio/wav")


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
    cl = request.headers.get("content-length")
    if cl and cl.isdigit() and int(cl) > MAX_STT_BYTES:
        raise HTTPException(413, f"audio exceeds {MAX_STT_BYTES // (1024 * 1024)} MB limit")
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > MAX_STT_BYTES:
            raise HTTPException(413, f"audio exceeds {MAX_STT_BYTES // (1024 * 1024)} MB limit")
        chunks.append(chunk)
    body = b"".join(chunks)
    if not body:
        raise HTTPException(400, "no audio")
    try:
        audio, rate = sf.read(io.BytesIO(body), dtype="float32")
    except Exception as e:
        raise HTTPException(400, "audio must be WAV") from e
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    if rate != STT.RATE:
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
