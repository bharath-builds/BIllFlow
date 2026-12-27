"""Text-to-speech engines: Kokoro (Apache-2.0), OmniVoice (CC BY-NC demo), Indic Parler-TTS (Apache-2.0)."""

from __future__ import annotations

import json
import os
import subprocess
import threading
import time
from pathlib import Path

import numpy as np
from fastapi import HTTPException

from config import HERE, OMNI_COMPILE, OMNI_CREDIT, OMNI_STEPS, REFS, Voice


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


class OmniVoiceTts:
    """
    OmniVoice (k2-fsa). Weights CC BY-NC 4.0: demo only. The owner picked, blind,
    the "female" sample for te/ta/mr/bn. References: voices/omnivoice/<lang>.wav + .txt
    (made by scripts/tools/freeze_voices.py).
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
        # The short reference (scripts/tools/shorten_refs.py) makes every step cheaper; fall back to the full one.
        short = REFS / f"{lang}.short.wav"
        return short if short.exists() else REFS / f"{lang}.wav"

    def synth(self, text: str, lang: str, voice: str, speed: float) -> np.ndarray:
        from omnivoice.models.omnivoice import OmniVoiceGenerationConfig

        ref = self._ref(lang)
        if not ref.exists():
            raise HTTPException(503, f"no reference voice for {lang}: run scripts/tools/freeze_voices.py")
        with self._lock:
            self.last_used = time.time()
            model = self._load()
            if lang not in self._prompts:
                self._prompts[lang] = model.create_voice_clone_prompt(str(ref), ref.with_suffix(".txt").read_text().strip())
            args = dict(
                text=text,
                language=lang,
                voice_clone_prompt=self._prompts[lang],
                speed=speed,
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
    AI4Bharat Indic Parler-TTS (Apache-2.0): Telugu voice Lalitha, commercial licence.
    Runs in parler_worker.py as a child process inside .venv-indic.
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
        if not self.loaded:
            env = {**os.environ, "HF_HUB_OFFLINE": os.environ.get("HF_HUB_OFFLINE", "1")}
            self._proc = subprocess.Popen(
                [str(self.PYTHON), str(HERE / "parler_worker.py")],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=None,
                env=env,
                cwd=str(HERE),
            )
        return self._proc

    def synth(self, text: str, lang: str, voice: str, speed: float) -> np.ndarray:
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
