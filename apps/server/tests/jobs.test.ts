import { afterEach, describe, expect, test } from "vite-plus/test";
import { startServer, type RunningServer, type ServerOptions } from "./support/server.ts";
import { TestClient } from "./support/client.ts";

const sentences = (n: number, from = 0) =>
  Array.from({ length: n }, (_, k) => ({ i: from + k, text: `Sentence number ${from + k}.` }));

const speak = (
  job: string,
  list: { i: number; text: string }[],
  extra: Record<string, unknown> = {},
) => ({
  type: "speak",
  job,
  voice: "Diana",
  device: "cpu",
  preprocess: false,
  from: list[0]?.i ?? 0,
  sentences: list,
  ...extra,
});

let server: RunningServer | undefined;
let client: TestClient | undefined;

async function start(options: ServerOptions = {}) {
  server = await startServer(options);
  client = await TestClient.connect(server.url, server.token);
  return { server, client };
}

afterEach(async () => {
  client?.close();
  await server?.stop();
  server = undefined;
  client = undefined;
});

describe("speaking", () => {
  test("each sentence arrives as an audio header followed by its WAV, in order", async () => {
    const { client } = await start();
    client.send(speak("j1", sentences(3)));
    await client.waitFor(() => client.audio.length === 3);
    expect(client.audio.map((a) => a.header)).toEqual([
      { type: "audio", job: "j1", i: 0, part: 0, last: true, ms: expect.any(Number) },
      { type: "audio", job: "j1", i: 1, part: 0, last: true, ms: expect.any(Number) },
      { type: "audio", job: "j1", i: 2, part: 0, last: true, ms: expect.any(Number) },
    ]);
    expect(new TextDecoder().decode(client.audio[0]!.wav.slice(0, 4))).toBe("RIFF");
  });

  test("the audio for a sentence does not depend on where it sits in the job", async () => {
    const { client } = await start();
    client.send(
      speak("a", [
        { i: 0, text: "Hello there." },
        { i: 1, text: "Another one." },
      ]),
    );
    await client.waitFor(() => client.audio.length === 2);
    client.send(speak("b", [{ i: 5, text: "Another one." }]));
    await client.waitFor(() => client.audio.length === 3);
    expect(client.audio[2]!.wav).toEqual(client.audio[1]!.wav);
    const seeds = (await server!.calls()).map((c) => [c.text, c.seed]);
    expect(
      seeds.filter(([text]) => text === "Another one.").every(([, s]) => s === seeds[1]![1]),
    ).toBe(true);
  });

  test("starts at `from` and ignores earlier sentences", async () => {
    const { client } = await start();
    client.send(speak("j1", sentences(8), { from: 5 }));
    await client.waitFor(() => client.audio.length === 3);
    expect(client.audioIndexes()).toEqual([5, 6, 7]);
  });

  test("an unknown voice is an error, not a crash", async () => {
    const { client } = await start();
    client.send(speak("j1", sentences(1), { voice: "Nobody" }));
    await client.waitFor(() => client.messages.some((m) => m.type === "error"));
    expect(client.messages.at(-1)).toMatchObject({ type: "error", job: "j1" });
    client.send(speak("j2", sentences(1)));
    await client.waitFor(() => client.audio.length === 1);
  });

  test("a failing sentence is reported with its index and the job carries on", async () => {
    const { client } = await start({ fake: { failOn: ["Sentence number 1."] } });
    client.send(speak("j1", sentences(3)));
    await client.waitFor(
      () => client.audio.length === 2 && client.messages.some((m) => m.type === "error"),
    );
    expect(client.messages.find((m) => m.type === "error")).toMatchObject({ job: "j1", i: 1 });
    expect(client.audioIndexes()).toEqual([0, 2]);
  });

  test("a crashed worker is replaced and the job carries on", async () => {
    const { client, server } = await start({ fake: { crashOn: ["Sentence number 1."] } });
    client.send(speak("j1", sentences(3)));
    await client.waitFor(
      () => client.audio.length === 2 && client.messages.some((m) => m.type === "error"),
    );
    expect(client.audioIndexes()).toEqual([0, 2]);
    expect((await server.state()).loaded).toEqual(["cpu"]);
  });

  test("parts of a long sentence share an index; `last` marks the final part", async () => {
    const { client } = await start();
    client.send(
      speak("j1", [
        { i: 0, text: "First part," },
        { i: 0, text: "second part," },
        { i: 0, text: "third part." },
        { i: 1, text: "Next." },
      ]),
    );
    await client.waitFor(() => client.audio.length === 4);
    expect(client.audio.map((a) => [a.header.i, a.header.part, a.header.last])).toEqual([
      [0, 0, false],
      [0, 1, false],
      [0, 2, true],
      [1, 0, true],
    ]);
  });
});

describe("lookahead and flow control", () => {
  test("generates at most N sentences past the last played, counting sentences not parts", async () => {
    const { client } = await start({ lookahead: 4 });
    client.send(speak("j1", sentences(12)));
    await client.waitFor(() => client.audio.length === 4);
    await client.settle();
    expect(client.audioIndexes()).toEqual([0, 1, 2, 3]);
  });

  test("a played message releases exactly one more sentence", async () => {
    const { client } = await start({ lookahead: 4 });
    client.send(speak("j1", sentences(12)));
    await client.waitFor(() => client.audio.length === 4);
    client.send({ type: "played", job: "j1", i: 0 });
    await client.waitFor(() => client.audio.length === 5);
    await client.settle();
    expect(client.audioIndexes()).toEqual([0, 1, 2, 3, 4]);
    client.send({ type: "played", job: "j1", i: 3 });
    await client.waitFor(() => client.audio.length === 8);
    await client.settle();
    expect(client.audioIndexes()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test("append adds sentences to a running job", async () => {
    const { client } = await start();
    client.send(speak("j1", sentences(2)));
    await client.waitFor(() => client.audio.length === 2);
    client.send({ type: "append", job: "j1", sentences: sentences(2, 2) });
    await client.waitFor(() => client.audio.length === 4);
    expect(client.audioIndexes()).toEqual([0, 1, 2, 3]);
  });
});

describe("seek and cancel", () => {
  test("seek forward drops the queue and continues from the target", async () => {
    const { client } = await start({ lookahead: 4 });
    client.send(speak("j1", sentences(12)));
    await client.waitFor(() => client.audio.length === 4);
    client.send({ type: "seek", job: "j1", i: 8 });
    await client.waitFor(() => client.audio.length === 8);
    await client.settle();
    expect(client.audioIndexes()).toEqual([0, 1, 2, 3, 8, 9, 10, 11]);
  });

  test("seek backward sends the earlier sentences again", async () => {
    const { client } = await start({ lookahead: 3 });
    client.send(speak("j1", sentences(8)));
    await client.waitFor(() => client.audio.length === 3);
    client.send({ type: "played", job: "j1", i: 2 });
    await client.waitFor(() => client.audio.length === 6);
    client.send({ type: "seek", job: "j1", i: 1 });
    await client.waitFor(() => client.audio.length === 9);
    await client.settle();
    expect(client.audioIndexes().slice(6)).toEqual([1, 2, 3]);
  });

  test("seek while a sentence is being generated cancels that generation", async () => {
    const { client, server } = await start({ fake: { delayMs: 250 } });
    client.send(speak("j1", sentences(10)));
    await new Promise((resolve) => setTimeout(resolve, 60));
    client.send({ type: "seek", job: "j1", i: 6 });
    await client.waitFor(() => client.audio.length >= 1);
    expect(client.audioIndexes()[0]).toBe(6);
    expect(
      (await server.calls()).some(
        (c) => c.text === "Sentence number 0." && c.outcome === "cancelled",
      ),
    ).toBe(true);
  });

  test("seek to a sentence the job does not have is an error", async () => {
    const { client } = await start();
    client.send(speak("j1", sentences(2)));
    await client.waitFor(() => client.audio.length === 2);
    client.send({ type: "seek", job: "j1", i: 99 });
    await client.waitFor(() => client.messages.some((m) => m.type === "error"));
    expect(client.messages.at(-1)).toMatchObject({ type: "error", job: "j1", i: 99 });
  });

  test("cancel stops the job, including the sentence in flight", async () => {
    const { client, server } = await start({ fake: { delayMs: 250 } });
    client.send(speak("j1", sentences(10)));
    await new Promise((resolve) => setTimeout(resolve, 60));
    client.send({ type: "cancel", job: "j1" });
    await client.settle(500);
    expect(client.audio).toEqual([]);
    expect((await server.calls()).map((c) => c.outcome)).toEqual(["cancelled"]);
    client.send(speak("j2", sentences(1)));
    await client.waitFor(() => client.audio.length === 1);
  });

  test("closing the connection cancels its jobs", async () => {
    const { client, server } = await start({ fake: { delayMs: 250 } });
    client.send(speak("j1", sentences(10)));
    await new Promise((resolve) => setTimeout(resolve, 60));
    client.close();
    await new Promise((resolve) => setTimeout(resolve, 600));
    const calls = await server.calls();
    expect(calls.length).toBe(1);
    expect(calls[0]!.outcome).toBe("cancelled");
  });

  test("messages about a job that no longer exists are ignored", async () => {
    const { client } = await start();
    client.send({ type: "played", job: "ghost", i: 3 });
    client.send({ type: "cancel", job: "ghost" });
    client.send(speak("j1", sentences(1)));
    await client.waitFor(() => client.audio.length === 1);
    expect(client.closed).toBeNull();
  });
});
