import io

import pytest

from reedr_worker.framing import FrameError, read_frame, write_frame


def test_a_frame_round_trips_header_and_body():
    stream = io.BytesIO()
    write_frame(stream, {"type": "audio", "id": "a1", "ms": 1200}, b"RIFF\x00\x01")
    stream.seek(0)
    assert read_frame(stream) == ({"type": "audio", "id": "a1", "ms": 1200}, b"RIFF\x00\x01")


def test_a_frame_without_a_body_has_an_empty_body():
    stream = io.BytesIO()
    write_frame(stream, {"op": "cancel", "id": "a1"})
    stream.seek(0)
    assert read_frame(stream) == ({"op": "cancel", "id": "a1"}, b"")


def test_frames_are_read_back_in_order():
    stream = io.BytesIO()
    for n in range(3):
        write_frame(stream, {"n": n}, bytes([n]) * n)
    stream.seek(0)
    assert [read_frame(stream) for _ in range(3)] == [
        ({"n": 0}, b""),
        ({"n": 1}, b"\x01"),
        ({"n": 2}, b"\x02\x02"),
    ]


def test_end_of_stream_is_none():
    assert read_frame(io.BytesIO()) is None


def test_the_wire_layout_is_two_big_endian_lengths_then_header_then_body():
    stream = io.BytesIO()
    write_frame(stream, {"a": 1}, b"xyz")
    assert stream.getvalue() == b"\x00\x00\x00\x07\x00\x00\x00\x03" + b'{"a":1}' + b"xyz"


def test_a_truncated_frame_is_an_error():
    stream = io.BytesIO(b"\x00\x00\x00\x07\x00\x00\x00\x03" + b'{"a":')
    with pytest.raises(FrameError):
        read_frame(stream)
