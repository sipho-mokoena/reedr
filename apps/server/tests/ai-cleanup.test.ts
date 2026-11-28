import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { RecordingStore, llmCacheKey, type RewriteItem } from "../src/llm/cache.ts";
import {
  startServer,
  type LlmOptions,
  type RunningServer,
  type ServerOptions,
} from "./support/server.ts";
import { TestClient } from "./support/client.ts";

let server: RunningServer | undefined;
const clients: TestClient[] = [];
const dirs: string[] = [];

const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "reedr-llm-"));
  dirs.push(dir);
  return dir;
};

/** Writes a recorded rewriter answer, exactly as a live run would have stored it. */
function record(dir: string, items: RewriteItem[], output: Record<string, string>) {
  new RecordingStore(dir).putSync(llmCacheKey({ items }), { items, output });
}

async function start(options: ServerOptions & { llm: LlmOptions }) {
  server = await startServer(options);
  const client = await TestClient.connect(server.url, server.token);
  clients.push(client);
  return client;
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.close();
  await server?.stop();
  server = undefined;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const sentences = (texts: string[], first = 0) => texts.map((text, k) => ({ i: first + k, text }));
const speak = (texts: string[], extra: Record<string, unknown> = {}, first = 0) => ({
  type: "speak",
  job: "j1",
  voice: "Diana",
  device: "cpu",
  preprocess: true,
  from: first,
  sentences: sentences(texts, first),
  ...extra,
});
const spoken = async () => (await server!.calls()).map((c) => c.text);

describe("ready", () => {
  test("says whether AI cleanup is available", async () => {
    const off = await start({ llm: { mode: "off" } });
    expect(off.messages[0]).toMatchObject({ type: "ready", llm: false });
    await server!.stop();
    const on = await start({ llm: { mode: "replay", dir: tempDir() } });
    expect(on.messages[0]).toMatchObject({ type: "ready", llm: true });
  });
});

describe("AI cleanup of a window", () => {
  const page = [
    "Share this on social media.",
    "Dr. Lind kept the light for 31 years.",
    "Click here to subscribe!",
    "She climbed 214 steps.",
  ];
  const items: RewriteItem[] = page.map((text, i) => ({ i, text }));

  test("speaks the rewritten text, and sends `skip` for sentences the AI emptied", async () => {
    const dir = tempDir();
    record(dir, items, {
      "0": "",
      "1": "Doctor Lind kept the light for thirty-one years.",
      "2": "",
      "3": "She climbed two hundred and fourteen steps.",
    });
    const client = await start({ llm: { mode: "replay", dir } });
    client.send(speak(page));
    await client.waitFor(
      () =>
        client.audio.length === 2 && client.messages.filter((m) => m.type === "skip").length === 2,
    );
    expect(client.messages.filter((m) => m.type === "skip")).toEqual([
      { type: "skip", job: "j1", i: 0 },
      { type: "skip", job: "j1", i: 2 },
    ]);
    expect(client.audioIndexes()).toEqual([1, 3]);
    expect(await spoken()).toEqual([
      "Doctor Lind kept the light for thirty-one years.",
      "She climbed two hundred and fourteen steps.",
    ]);
    expect(client.messages.some((m) => m.type === "notice")).toBe(false);
  });

  test("a skipped sentence still counts against the lookahead, so flow control stays in step", async () => {
    const dir = tempDir();
    record(dir, items, { "0": "", "1": "One.", "2": "", "3": "Three." });
    const client = await start({ llm: { mode: "replay", dir }, lookahead: 2 });
    client.send(speak(page));
    await client.waitFor(
      () =>
        client.messages.filter((m) => m.type === "skip").length === 1 && client.audio.length === 1,
    );
    await client.settle();
    // lookahead 2: sentences 0 (skipped) and 1 (spoken); nothing further until the client reports `played`.
    expect(client.audioIndexes()).toEqual([1]);
    expect(client.messages.filter((m) => m.type === "skip")).toHaveLength(1);
  });

  test("a sentence the AI says nothing about is read as it was", async () => {
    const dir = tempDir();
    record(dir, items.slice(0, 2), { "1": "Only this one changed." });
    const client = await start({ llm: { mode: "replay", dir } });
    client.send(speak(page.slice(0, 2)));
    await client.waitFor(() => client.audio.length === 2);
    expect(await spoken()).toEqual(["Share this on social media.", "Only this one changed."]);
  });

  test("with preprocess off the AI is not asked at all", async () => {
    const client = await start({ llm: { mode: "replay", dir: tempDir() } });
    client.send(speak(page.slice(0, 2), { preprocess: false }));
    await client.waitFor(() => client.audio.length === 2);
    expect(await server!.llmRequests()).toEqual([]);
    expect(await spoken()).toEqual(page.slice(0, 2));
  });
});

describe("windows are fixed from the start of the document", () => {
  const texts = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} here.`);
  const windowItems = (from: number, to: number): RewriteItem[] =>
    texts.slice(from, to + 1).map((text, k) => ({ i: from + k, text }));
  const upper = (items: RewriteItem[]) =>
    Object.fromEntries(items.map((it) => [String(it.i), it.text.toUpperCase()]));

  function recordWindows(dir: string) {
    record(dir, windowItems(0, 4), upper(windowItems(0, 4)));
    record(dir, windowItems(5, 11), upper(windowItems(5, 11)));
  }

  test("sentences 0-4 are one window and 5 onwards the next; the next is fetched ahead of need", async () => {
    const dir = tempDir();
    recordWindows(dir);
    const client = await start({ llm: { mode: "replay", dir }, lookahead: 12 });
    client.send(speak(texts));
    await client.waitFor(() => client.audio.length === 12);
    expect((await spoken())[7]).toBe("SENTENCE NUMBER 7 HERE.");
    expect(await server!.llmRequests()).toEqual([
      [0, 1, 2, 3, 4],
      [5, 6, 7, 8, 9, 10, 11],
    ]);
  });

  test("a seek into a window reuses it: no new request", async () => {
    const dir = tempDir();
    recordWindows(dir);
    const client = await start({ llm: { mode: "replay", dir }, lookahead: 12 });
    client.send(speak(texts));
    await client.waitFor(() => client.audio.length === 12);
    client.send({ type: "seek", job: "j1", i: 6 });
    await client.waitFor(() => client.audio.length === 12 + 6);
    client.send({ type: "seek", job: "j1", i: 1 });
    await client.waitFor(() => client.audio.length === 12 + 6 + 11);
    expect(await server!.llmRequests()).toHaveLength(2);
  });

  test("after a reconnect the same window is asked the same question: the answer is the recorded one", async () => {
    const dir = tempDir();
    recordWindows(dir);
    const client = await start({ llm: { mode: "replay", dir }, lookahead: 12 });
    // The client resends from sentence 6, but includes the earlier sentences of that window as context.
    client.send({ ...speak(texts.slice(5), {}, 5), from: 6 });
    await client.waitFor(() => client.audio.length === 6);
    expect(client.audioIndexes()).toEqual([6, 7, 8, 9, 10, 11]);
    expect(client.messages.some((m) => m.type === "notice")).toBe(false);
    expect((await spoken())[0]).toBe("SENTENCE NUMBER 6 HERE.");
  });
});

describe("code and table blocks", () => {
  test("a block is spoken as one short line; its other sentences are skipped", async () => {
    const dir = tempDir();
    const items: RewriteItem[] = [
      { i: 0, text: "Before the code." },
      { i: 1, text: "lamp.on(); lamp.rotate(30);", kind: "code" },
      { i: 2, text: "lamp.on(); lamp.rotate(30);", kind: "code" },
      { i: 3, text: "After the code." },
    ];
    record(dir, items, {
      "0": "Before the code.",
      "1": "A short snippet that switches the lamp on and rotates it.",
      "2": "",
      "3": "After the code.",
    });
    const client = await start({ llm: { mode: "replay", dir } });
    client.send(
      speak(
        [
          "Before the code.",
          "There is a code block here.",
          "There is a code block here.",
          "After the code.",
        ],
        {
          blocks: [
            {
              kind: "code",
              sentences: [
                { i: 1, text: "lamp.on(); lamp.rotate(30);" },
                { i: 2, text: "lamp.on(); lamp.rotate(30);" },
              ],
            },
          ],
        },
      ),
    );
    await client.waitFor(
      () => client.audio.length === 3 && client.messages.some((m) => m.type === "skip"),
    );
    expect(await spoken()).toEqual([
      "Before the code.",
      "A short snippet that switches the lamp on and rotates it.",
      "After the code.",
    ]);
    expect(client.messages.filter((m) => m.type === "skip")).toEqual([
      { type: "skip", job: "j1", i: 2 },
    ]);
  });

  test("without AI cleanup the block's placeholder line is read as it is", async () => {
    const client = await start({ llm: { mode: "off" } });
    client.send(
      speak(["There is a code block here."], {
        preprocess: false,
        blocks: [{ kind: "code", sentences: [{ i: 0, text: "x = 1" }] }],
      }),
    );
    await client.waitFor(() => client.audio.length === 1);
    expect(await spoken()).toEqual(["There is a code block here."]);
  });
});

describe("golden: a recording of the live model -> spoken text", () => {
  const fixtures = join(import.meta.dirname, "fixtures/llm");
  const { items } = JSON.parse(readFileSync(join(fixtures, "lighthouse.input.json"), "utf8")) as {
    items: RewriteItem[];
  };

  test("replays the real answer: numbers spoken, page furniture skipped, the code block in one line", async () => {
    const client = await start({ llm: { mode: "replay", dir: fixtures }, lookahead: 5 });
    client.send(
      speak(
        [
          "Dr. Mara Lind kept the light at Cape Orrin for 31 years.",
          "Share this story on social media.",
          "She climbed 214 steps every evening, in all weathers.",
          "There is a code block here.",
          "Subscribe to our newsletter for more stories like this.",
        ],
        { blocks: [{ kind: "code", sentences: [{ i: 3, text: items[3]!.text }] }] },
      ),
    );
    await client.waitFor(
      () =>
        client.audio.length === 3 && client.messages.filter((m) => m.type === "skip").length === 2,
    );
    expect(await spoken()).toEqual([
      "Doctor Mara Lind kept the light at Cape Orrin for thirty-one years.",
      "She climbed two hundred and fourteen steps every evening, in all weathers.",
      "A short code snippet that turns the lamp on and rotates it thirty degrees.",
    ]);
    expect(
      client.messages.filter((m) => m.type === "skip").map((m) => (m as { i: number }).i),
    ).toEqual([1, 4]);
    expect(client.audioIndexes()).toEqual([0, 2, 3]);
    expect(client.messages.some((m) => m.type === "notice")).toBe(false);
  });
});

describe("fallback to the rule-based text", () => {
  const page = ["First sentence here.", "Second sentence here."];

  test("when `claude` is not available the user is told, once, and the reading goes ahead", async () => {
    const client = await start({ llm: { mode: "off" } });
    client.send(speak(page));
    await client.waitFor(() => client.audio.length === 2);
    const notices = client.messages.filter((m) => m.type === "notice");
    expect(notices).toEqual([
      { type: "notice", job: "j1", message: expect.stringMatching(/AI cleanup unavailable/i) },
    ]);
    expect(await spoken()).toEqual(page);
  });

  test("when the rewriter fails the rule-based text is spoken and a notice is sent", async () => {
    const client = await start({ llm: { mode: "fail" } });
    client.send(speak(page));
    await client.waitFor(() => client.audio.length === 2);
    expect(client.messages.filter((m) => m.type === "notice")).toHaveLength(1);
    expect(await spoken()).toEqual(page);
  });

  test("a window that times out falls back too", async () => {
    const client = await start({ llm: { mode: "hang", timeoutMs: 250 } });
    const started = Date.now();
    client.send(speak(page));
    await client.waitFor(() => client.audio.length === 2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(240);
    expect(client.messages.filter((m) => m.type === "notice")).toHaveLength(1);
    expect(await spoken()).toEqual(page);
  });

  test("fallback output is never cached", async () => {
    const client = await start({ llm: { mode: "fail" } });
    client.send(speak(page));
    await client.waitFor(() => client.audio.length === 2);
    const llmCache = join(server!.configDir, "llm-cache");
    const files = (() => {
      try {
        return readdirSync(llmCache);
      } catch {
        return [];
      }
    })();
    expect(files).toEqual([]);
  });
});
