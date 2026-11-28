"""The worker's request loop: frames in on stdin, frames out on stdout, one generation at a time.

Torch seeding is process-global, so this loop must never generate two things at once; the reader
thread only queues requests and records cancellations.
"""

import hashlib
import queue
import threading
from typing import BinaryIO, Protocol, Iterator

import numpy as np

from .framing import read_frame, write_frame
from .wav import encode_wav


class Engine(Protocol):
    device: str
    sample_rate: int
    info: dict

    def stream(self, text: str, voice: str, seed: int) -> Iterator[np.ndarray]: ...


def serve(engine: Engine, stdin: BinaryIO, stdout: BinaryIO) -> None:
    inbox: "queue.Queue[dict | None]" = queue.Queue()
    lock = threading.Lock()
    pending: set[str] = set()  # generate requests received and not yet answered
    cancelled: set[str] = set()

    def reader() -> None:
        try:
            while (frame := read_frame(stdin)) is not None:
                header, _ = frame
                op = header.get("op")
                if op == "cancel":
                    with lock:
                        if header["id"] in pending:
                            cancelled.add(header["id"])
                    continue
                if op == "generate":
                    with lock:
                        pending.add(header["id"])
                inbox.put(header)
        finally:
            inbox.put(None)

    threading.Thread(target=reader, daemon=True).start()
    write_frame(stdout, {"type": "ready", "device": engine.device, **engine.info})

    def is_cancelled(request_id: str) -> bool:
        with lock:
            return request_id in cancelled

    def finish(request_id: str) -> None:
        with lock:
            pending.discard(request_id)
            cancelled.discard(request_id)

    while (request := inbox.get()) is not None:
        op = request.get("op")
        if op == "shutdown":
            return
        if op != "generate":
            continue
        request_id = request["id"]
        try:
            if is_cancelled(request_id):
                write_frame(stdout, {"type": "cancelled", "id": request_id})
                continue
            chunks = []
            for chunk in engine.stream(request["text"], request["voice"], request["seed"]):
                chunks.append(chunk)
                if is_cancelled(request_id):  # between chunks, never inside one
                    break
            if is_cancelled(request_id):
                write_frame(stdout, {"type": "cancelled", "id": request_id})
                continue
            encoded = encode_wav(chunks, engine.sample_rate)
            write_frame(
                stdout,
                {
                    "type": "audio",
                    "id": request_id,
                    "ms": encoded.ms,
                    "sha256": hashlib.sha256(encoded.wav).hexdigest(),
                },
                encoded.wav,
            )
        except Exception as error:  # noqa: BLE001 - report every failure, keep serving
            write_frame(stdout, {"type": "error", "id": request_id, "message": f"{type(error).__name__}: {error}"})
        finally:
            finish(request_id)
