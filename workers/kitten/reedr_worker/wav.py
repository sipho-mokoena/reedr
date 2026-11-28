"""Chunks of float audio to one 16-bit mono WAV, byte-for-byte reproducible."""

import io
import wave
from typing import NamedTuple, Sequence

import numpy as np


class EncodedAudio(NamedTuple):
    wav: bytes
    ms: int


def encode_wav(chunks: Sequence[np.ndarray], sample_rate: int, gap_s: float = 0.15) -> EncodedAudio:
    gap = np.zeros(int(gap_s * sample_rate), dtype=np.float32)
    pieces: list[np.ndarray] = []
    for index, chunk in enumerate(chunks):
        if index:
            pieces.append(gap)
        pieces.append(np.asarray(chunk, dtype=np.float32))
    audio = np.concatenate(pieces) if pieces else np.zeros(0, dtype=np.float32)
    # Scale by 32767 (symmetric) and round to nearest-even; the clip makes the cast total.
    samples = np.rint(np.clip(audio, -1.0, 1.0) * 32767.0).astype("<i2")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(sample_rate)
        writer.writeframes(samples.tobytes())
    return EncodedAudio(buffer.getvalue(), round(len(samples) * 1000 / sample_rate))
