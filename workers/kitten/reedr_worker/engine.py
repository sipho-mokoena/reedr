"""KittenTTS 2 mini on one device (cpu or cuda), seeded per generation."""

import json
import os
from pathlib import Path
from typing import Iterator

import numpy as np

from .determinism import check_exact
from .wav import encode_wav

PINS = json.loads((Path(__file__).resolve().parents[3] / "pins.json").read_text())
MODEL_REPO = PINS["model"]["repo"]
MODEL_REVISION = PINS["model"]["revision"]
LANGUAGE = "en"
_FILES = ["config.json", "vocab.json", "voices_en.npz", "kitten_tts_2_mini.safetensors", "g2p/*", "g2p/**"]
SELF_CHECK_TEXT = "Determinism check, one two three."


def hf_home() -> str:
    return os.environ.setdefault("HF_HOME", str(Path.home() / ".local/share/reedr/hf"))


class KittenEngine:
    sample_rate = 24000

    def __init__(self, device: str):
        if device not in ("cpu", "cuda"):
            raise ValueError(f"device must be cpu or cuda, not {device!r}")
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        hf_home()
        import torch
        from huggingface_hub import snapshot_download
        from kittenml import KittenTTS

        self.device = device
        self._torch = torch
        if device == "cuda":
            torch.backends.cudnn.deterministic = True
            torch.backends.cudnn.benchmark = False
            torch.use_deterministic_algorithms(True)
        path = snapshot_download(MODEL_REPO, revision=MODEL_REVISION, allow_patterns=_FILES)
        self._model = KittenTTS(path, backend="torch", device=device)
        self.voices = list(self._model.available_voices[LANGUAGE])
        # The weights are loaded lazily on the first call, and loading consumes random numbers.
        # Do it before any seeded generation so a seed means the same thing in every process.
        list(self._model.generate_stream("Warm up.", voice=self.voices[0]))
        exact, note = check_exact(lambda: self._self_check_bytes())
        self.info = {
            "revision": MODEL_REVISION,
            "voices": self.voices,
            "exact": exact,
            "versions": self._versions(),
        }
        if note:
            self.info["exactNote"] = note

    def _self_check_bytes(self) -> bytes:
        return encode_wav(list(self.stream(SELF_CHECK_TEXT, self.voices[0], 1)), self.sample_rate).wav

    def _versions(self) -> dict:
        import kittenml

        torch = self._torch
        versions = {"torch": torch.__version__, "kittenml": kittenml.__version__}
        if self.device == "cuda":
            versions["cuda"] = torch.version.cuda
            versions["gpu"] = torch.cuda.get_device_name(0)
        return versions

    def stream(self, text: str, voice: str, seed: int) -> Iterator[np.ndarray]:
        self._torch.manual_seed(seed)  # seeds the CPU and every CUDA generator
        for chunk in self._model.generate_stream(text, voice=voice):
            if self.device == "cuda":
                self._torch.cuda.synchronize()
            yield chunk
