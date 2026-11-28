"""Length-prefixed frames shared by both directions of the worker's stdio.

    u32 big-endian header length | u32 big-endian body length | header (compact JSON) | body bytes
"""

import json
import struct
from typing import BinaryIO

_LENGTHS = struct.Struct(">II")


class FrameError(Exception):
    """The stream ended in the middle of a frame."""


def write_frame(stream: BinaryIO, header: dict, body: bytes = b"") -> None:
    encoded = json.dumps(header, separators=(",", ":")).encode("utf-8")
    stream.write(_LENGTHS.pack(len(encoded), len(body)) + encoded + body)
    stream.flush()


def _read_exactly(stream: BinaryIO, count: int) -> bytes:
    data = stream.read(count)
    if len(data) != count:
        raise FrameError(f"expected {count} bytes, got {len(data)}")
    return data


def read_frame(stream: BinaryIO) -> tuple[dict, bytes] | None:
    """The next (header, body), or None at a clean end of stream."""
    lengths = stream.read(_LENGTHS.size)
    if not lengths:
        return None
    if len(lengths) != _LENGTHS.size:
        raise FrameError("truncated frame prefix")
    header_length, body_length = _LENGTHS.unpack(lengths)
    header = json.loads(_read_exactly(stream, header_length))
    body = _read_exactly(stream, body_length) if body_length else b""
    return header, body
