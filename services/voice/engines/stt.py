"""Speech-to-text engine: IndicConformer 600M multilingual (ONNX on CPU)."""

from __future__ import annotations

import importlib.util
import threading
import time

import numpy as np


class IndicConformerStt:
    """
    AI4Bharat IndicConformer 600M multilingual (MIT model card; check the
    training-data terms before a commercial release). ONNX graphs on CPU via
    onnxruntime. CTC decoding: same accuracy as RNNT on the command script, faster.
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
