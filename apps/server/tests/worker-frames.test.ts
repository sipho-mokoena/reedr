import { describe, expect, test } from "vite-plus/test";
import { FrameDecoder, encodeFrame } from "../src/worker-frames.ts";

// The same literal bytes workers/kitten/tests/test_framing.py pins for the Python side.
const WIRE = Uint8Array.from([0, 0, 0, 7, 0, 0, 0, 3, ...new TextEncoder().encode('{"a":1}xyz')]);

describe("worker frames", () => {
  test("encodes to the layout the Python worker reads", () => {
    expect(encodeFrame({ a: 1 }, new TextEncoder().encode("xyz"))).toEqual(WIRE);
  });

  test("decodes a frame, header and body", () => {
    const frames = new FrameDecoder().push(WIRE);
    expect(frames).toHaveLength(1);
    expect(frames[0]!.header).toEqual({ a: 1 });
    expect(new TextDecoder().decode(frames[0]!.body)).toBe("xyz");
  });

  test("decodes frames that arrive split at arbitrary byte boundaries", () => {
    const decoder = new FrameDecoder();
    const both = new Uint8Array([...WIRE, ...encodeFrame({ b: 2 })]);
    const seen: unknown[] = [];
    for (const byte of both) seen.push(...decoder.push(Uint8Array.of(byte)).map((f) => f.header));
    expect(seen).toEqual([{ a: 1 }, { b: 2 }]);
  });

  test("a frame without a body has an empty body", () => {
    const [frame] = new FrameDecoder().push(encodeFrame({ op: "cancel" }));
    expect(frame!.body).toEqual(new Uint8Array());
  });
});
