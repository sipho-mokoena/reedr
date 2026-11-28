"""Determinism of the real KittenTTS model, through the real worker process and its stdio protocol.

Slow (model load per process). Deselect with `-m "not model"`; GPU cases also need CUDA.
"""

import hashlib
import subprocess
import sys
import threading
from pathlib import Path

import pytest
import torch

from reedr_worker.framing import read_frame, write_frame

pytestmark = pytest.mark.model
ROOT = Path(__file__).resolve().parent.parent
PINS = __import__("json").loads((ROOT.parent.parent / "pins.json").read_text())

SENTENCES = [
    "Hello there, this is a test of the reader.",
    "Dr. Smith went to Washington, and he stayed for two weeks.",
    "Then he left.",
]
DEVICES = [
    pytest.param("cpu", id="cpu"),
    pytest.param(
        "cuda",
        id="gpu",
        marks=[pytest.mark.gpu, pytest.mark.skipif(not torch.cuda.is_available(), reason="no CUDA device")],
    ),
]


class RealWorker:
    def __init__(self, device):
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "reedr_worker", "--device", device],
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        )
        header, _ = read_frame(self.proc.stdout)
        assert header["type"] == "ready", header
        self.ready = header

    def generate(self, id, text, seed, voice="Diana"):
        write_frame(self.proc.stdin, {"op": "generate", "id": id, "text": text, "voice": voice, "seed": seed})
        header, wav = read_frame(self.proc.stdout)
        assert header["type"] == "audio", header
        assert header["sha256"] == hashlib.sha256(wav).hexdigest()
        return header["sha256"], header["ms"]

    def close(self):
        write_frame(self.proc.stdin, {"op": "shutdown"})
        self.proc.wait(timeout=30)


@pytest.fixture(scope="module", params=DEVICES)
def worker(request):
    w = RealWorker(request.param)
    yield w
    w.close()


def test_it_reports_the_pinned_model_revision_and_its_voices(worker):
    assert worker.ready["revision"] == PINS["model"]["revision"]
    assert "Diana" in worker.ready["voices"]


def test_the_same_sentence_twice_gives_the_same_sha256(worker):
    first, _ = worker.generate("a", SENTENCES[0], seed=1234)
    second, _ = worker.generate("b", SENTENCES[0], seed=1234)
    assert first == second


def test_a_different_seed_gives_different_audio(worker):
    a, _ = worker.generate("a", SENTENCES[0], seed=1)
    b, _ = worker.generate("b", SENTENCES[0], seed=2)
    assert a != b


def test_the_result_does_not_depend_on_what_was_generated_before(worker):
    alone, _ = worker.generate("a", SENTENCES[1], seed=99)
    worker.generate("noise", SENTENCES[2], seed=5)
    worker.generate("noise2", SENTENCES[0], seed=6)
    after, _ = worker.generate("b", SENTENCES[1], seed=99)
    assert alone == after


def test_it_verified_its_own_exactness_at_load(worker):
    assert worker.ready["exact"] is True, worker.ready.get("exactNote")


def test_speech_has_a_plausible_duration(worker):
    _, ms = worker.generate("a", SENTENCES[0], seed=1234)
    assert 1500 < ms < 8000


@pytest.mark.gpu
@pytest.mark.skipif(not torch.cuda.is_available(), reason="no CUDA device")
def test_cpu_and_gpu_jobs_running_at_the_same_time_match_their_solo_hashes():
    cpu, gpu = RealWorker("cpu"), RealWorker("cuda")
    try:
        solo = {
            d: [w.generate(f"s{n}", s, seed=n + 10)[0] for n, s in enumerate(SENTENCES)]
            for d, w in (("cpu", cpu), ("cuda", gpu))
        }
        concurrent: dict[str, list[str]] = {}

        def run(name, w):
            concurrent[name] = [w.generate(f"c{n}", s, seed=n + 10)[0] for n, s in enumerate(SENTENCES)]

        threads = [threading.Thread(target=run, args=(n, w)) for n, w in (("cpu", cpu), ("cuda", gpu))]
        [t.start() for t in threads]
        [t.join() for t in threads]
        assert concurrent == solo
    finally:
        cpu.close()
        gpu.close()
