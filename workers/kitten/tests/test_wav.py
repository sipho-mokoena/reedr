import io
import wave

import numpy as np

from reedr_worker.wav import encode_wav

RATE = 24000


def read(wav_bytes):
    with wave.open(io.BytesIO(wav_bytes)) as w:
        return w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes(), w.readframes(w.getnframes())


def test_a_chunk_becomes_a_mono_16_bit_wav_at_the_model_rate():
    chunk = np.zeros(RATE, dtype=np.float32)
    rate, channels, width, frames, _ = read(encode_wav([chunk], RATE).wav)
    assert (rate, channels, width, frames) == (RATE, 1, 2, RATE)


def test_duration_is_reported_in_milliseconds():
    assert encode_wav([np.zeros(RATE // 2, dtype=np.float32)], RATE).ms == 500


def test_chunks_are_joined_with_a_gap_of_silence_between_them():
    one = np.full(RATE, 0.5, dtype=np.float32)
    encoded = encode_wav([one, one], RATE, gap_s=0.15)
    _, _, _, frames, data = read(encoded.wav)
    assert frames == 2 * RATE + int(0.15 * RATE)
    samples = np.frombuffer(data, dtype="<i2")
    assert np.all(samples[RATE : RATE + int(0.15 * RATE)] == 0)
    assert encoded.ms == 2150


def test_samples_are_scaled_and_clipped_to_int16():
    chunk = np.array([0.0, 0.5, -0.5, 2.0, -2.0], dtype=np.float32)
    _, _, _, _, data = read(encode_wav([chunk], RATE).wav)
    assert np.frombuffer(data, dtype="<i2").tolist() == [0, 16384, -16384, 32767, -32767]


def test_the_same_audio_always_encodes_to_the_same_bytes():
    chunk = np.sin(np.linspace(0, 100, RATE)).astype(np.float32)
    assert encode_wav([chunk], RATE).wav == encode_wav([chunk.copy()], RATE).wav
