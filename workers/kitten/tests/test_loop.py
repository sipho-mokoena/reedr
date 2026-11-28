import hashlib
import os
import threading
import time

import numpy as np
import pytest

from reedr_worker.framing import read_frame, write_frame
from reedr_worker.loop import serve

RATE = 24000


class FakeEngine:
    """Deterministic stand-in: the audio is a function of (text, voice, seed) only."""

    device = "cpu"
    sample_rate = RATE
    info = {"revision": "rev123", "voices": ["Diana", "Otis"], "exact": True}

    def __init__(self, chunks_per_text=2):
        self.chunks_per_text = chunks_per_text
        self.after_first_chunk = None  # called once the first chunk has been yielded
        self.calls = []

    def stream(self, text, voice, seed):
        self.calls.append((text, voice, seed))
        if text == "explode":
            raise RuntimeError("model blew up")
        for n in range(self.chunks_per_text):
            rng = np.random.default_rng([seed, n, len(text), sum(map(ord, voice))])
            yield (rng.random(2400, dtype=np.float32) - 0.5).astype(np.float32)
            if n == 0 and self.after_first_chunk:
                self.after_first_chunk()


class Pipes:
    """A running `serve` with real OS pipes, like the process Elysia will spawn."""

    def __init__(self, engine):
        in_r, in_w = os.pipe()
        out_r, out_w = os.pipe()
        self.to_worker = os.fdopen(in_w, "wb")
        self.from_worker = os.fdopen(out_r, "rb")
        self.thread = threading.Thread(
            target=serve, args=(engine, os.fdopen(in_r, "rb"), os.fdopen(out_w, "wb")), daemon=True
        )
        self.thread.start()

    def send(self, header):
        write_frame(self.to_worker, header)

    def recv(self):
        return read_frame(self.from_worker)

    def close(self):
        self.to_worker.close()
        self.thread.join(timeout=5)
        assert not self.thread.is_alive()


@pytest.fixture
def worker():
    engine = FakeEngine()
    pipes = Pipes(engine)
    yield engine, pipes
    pipes.close()


def generate(id, text="Hello there.", voice="Diana", seed=7):
    return {"op": "generate", "id": id, "text": text, "voice": voice, "seed": seed}


def test_it_announces_itself_before_doing_anything(worker):
    _, pipes = worker
    header, body = pipes.recv()
    assert header == {
        "type": "ready",
        "device": "cpu",
        "revision": "rev123",
        "voices": ["Diana", "Otis"],
        "exact": True,
    }
    assert body == b""


def test_generate_answers_with_one_wav_and_its_hash(worker):
    _, pipes = worker
    pipes.recv()
    pipes.send(generate("a1"))
    header, wav = pipes.recv()
    assert header["type"] == "audio" and header["id"] == "a1"
    assert wav[:4] == b"RIFF"
    assert header["sha256"] == hashlib.sha256(wav).hexdigest()
    assert header["ms"] == round((2 * 2400 + int(0.15 * RATE)) * 1000 / RATE)


def test_the_same_request_gives_the_same_bytes_and_a_different_seed_does_not(worker):
    _, pipes = worker
    pipes.recv()
    pipes.send(generate("a", seed=7))
    pipes.send(generate("b", seed=7))
    pipes.send(generate("c", seed=8))
    first, second, third = pipes.recv()[1], pipes.recv()[1], pipes.recv()[1]
    assert first == second
    assert first != third


def test_requests_are_served_one_at_a_time_in_order(worker):
    _, pipes = worker
    pipes.recv()
    for n in range(3):
        pipes.send(generate(f"r{n}"))
    assert [pipes.recv()[0]["id"] for _ in range(3)] == ["r0", "r1", "r2"]


def test_a_cancel_between_chunks_stops_generation_and_sends_no_audio():
    engine = FakeEngine(chunks_per_text=5)
    pipes = Pipes(engine)
    pipes.recv()
    seen_after_cancel = []

    def after_first_chunk():
        # Called from the worker thread while generation is mid-sentence.
        pipes.send({"op": "cancel", "id": "a1"})
        time.sleep(0.2)  # let the reader thread see the cancel before the next chunk

    engine.after_first_chunk = after_first_chunk
    pipes.send(generate("a1"))
    pipes.send(generate("a2"))
    first = pipes.recv()[0]
    engine.after_first_chunk = None
    second = pipes.recv()
    seen_after_cancel.extend([first, second[0]])
    pipes.close()
    assert seen_after_cancel[0] == {"type": "cancelled", "id": "a1"}
    assert seen_after_cancel[1]["type"] == "audio" and seen_after_cancel[1]["id"] == "a2"


def test_a_cancel_for_a_request_that_has_not_started_skips_it(worker):
    engine, pipes = worker
    pipes.recv()
    gate = threading.Event()
    engine.after_first_chunk = gate.wait  # hold a1 mid-sentence
    pipes.send(generate("a1"))
    pipes.send(generate("a2", text="never spoken"))
    pipes.send({"op": "cancel", "id": "a2"})
    gate.set()
    headers = [pipes.recv()[0], pipes.recv()[0]]
    assert [(h["type"], h["id"]) for h in headers] == [("audio", "a1"), ("cancelled", "a2")]
    assert all(call[0] != "never spoken" for call in engine.calls)


def test_a_failing_generation_is_reported_and_the_worker_carries_on(worker):
    _, pipes = worker
    pipes.recv()
    pipes.send(generate("bad", text="explode"))
    pipes.send(generate("good"))
    error = pipes.recv()[0]
    assert error["type"] == "error" and error["id"] == "bad" and "model blew up" in error["message"]
    assert pipes.recv()[0]["type"] == "audio"


def test_shutdown_ends_the_loop(worker):
    _, pipes = worker
    pipes.recv()
    pipes.send({"op": "shutdown"})
    pipes.thread.join(timeout=5)
    assert not pipes.thread.is_alive()
