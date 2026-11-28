import { describe, expect, test } from "vite-plus/test";
import { parseClientMessage, parseServerMessage, PROTOCOL_CLOSE } from "../src/index.ts";

const speak = {
  type: "speak",
  job: "j1",
  voice: "Diana",
  device: "auto",
  preprocess: false,
  from: 0,
  sentences: [
    { i: 0, text: "Hello." },
    { i: 1, text: "World." },
  ],
};

describe("parseClientMessage", () => {
  test("accepts every client message in the protocol", () => {
    const messages = [
      { type: "hello", token: "t", client: "reedr-extension/0.1" },
      speak,
      { ...speak, blocks: [{ kind: "code", sentences: [{ i: 1, text: "x = 1" }] }] },
      { type: "append", job: "j1", sentences: [{ i: 2, text: "More." }] },
      { type: "played", job: "j1", i: 1 },
      { type: "seek", job: "j1", i: 0 },
      { type: "cancel", job: "j1" },
    ];
    for (const message of messages) {
      expect(parseClientMessage(JSON.stringify(message))).toEqual({ ok: true, value: message });
    }
  });

  test("rejects text that is not JSON", () => {
    const result = parseClientMessage("{nope");
    expect(result.ok).toBe(false);
  });

  test("rejects unknown message types", () => {
    expect(parseClientMessage(JSON.stringify({ type: "dance" }))).toMatchObject({ ok: false });
  });

  test.each([
    ["a missing token", { type: "hello", client: "c" }],
    ["a bad device", { ...speak, device: "tpu" }],
    ["a non-boolean preprocess", { ...speak, preprocess: "yes" }],
    ["a negative from", { ...speak, from: -1 }],
    ["a fractional sentence index", { ...speak, sentences: [{ i: 0.5, text: "x" }] }],
    ["an empty sentence", { ...speak, sentences: [{ i: 0, text: "" }] }],
    ["a bad block kind", { ...speak, blocks: [{ kind: "image", sentences: [] }] }],
    ["a played without an index", { type: "played", job: "j1" }],
    ["a cancel without a job", { type: "cancel" }],
  ])("rejects %s", (_name, message) => {
    expect(parseClientMessage(JSON.stringify(message))).toMatchObject({ ok: false });
  });

  test("rejects sentences whose parts are not contiguous", () => {
    const interleaved = {
      ...speak,
      sentences: [
        { i: 0, text: "a," },
        { i: 1, text: "b." },
        { i: 0, text: "c." },
      ],
    };
    expect(parseClientMessage(JSON.stringify(interleaved))).toMatchObject({ ok: false });
  });

  test("says what is wrong", () => {
    const result = parseClientMessage(JSON.stringify({ ...speak, device: "tpu" }));
    expect(result).toEqual({ ok: false, error: expect.stringContaining("device") });
  });
});

describe("parseServerMessage", () => {
  test("accepts every server message in the protocol", () => {
    const messages = [
      {
        type: "ready",
        engine: "kitten-tts-2-mini@8e89ae2",
        voices: ["Diana"],
        devices: ["cpu", "gpu"],
        llm: false,
      },
      { type: "audio", job: "j1", i: 0, part: 0, last: true, ms: 1200 },
      { type: "skip", job: "j1", i: 3 },
      { type: "notice", job: "j1", message: "AI cleanup unavailable" },
      { type: "error", job: "j1", i: 2, message: "boom" },
    ];
    for (const message of messages) {
      expect(parseServerMessage(JSON.stringify(message))).toEqual({ ok: true, value: message });
    }
  });

  test("rejects an audio header without a duration", () => {
    expect(
      parseServerMessage(JSON.stringify({ type: "audio", job: "j", i: 0, part: 0, last: true })),
    ).toMatchObject({ ok: false });
  });
});

test("the bad-token close code is 4401", () => {
  expect(PROTOCOL_CLOSE.badToken).toBe(4401);
});
