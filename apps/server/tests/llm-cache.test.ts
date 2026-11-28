import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vite-plus/test";
import {
  CachingRewriter,
  NoRecordingError,
  RecordingStore,
  ReplayRewriter,
  llmCacheKey,
  normalizeOutput,
  type RewriteRequest,
  type Rewriter,
} from "../src/llm/cache.ts";

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "reedr-llmcache-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const request: RewriteRequest = {
  items: [
    { i: 0, text: "Hello." },
    { i: 1, text: "Share this!" },
  ],
};

class CountingRewriter implements Rewriter {
  calls = 0;
  constructor(private readonly behaviour: "ok" | "fail" = "ok") {}
  async available() {
    return true;
  }
  async rewrite() {
    this.calls++;
    if (this.behaviour === "fail") throw new Error("claude exploded");
    return { "0": "Hello.", "1": "" };
  }
}

describe("llmCacheKey", () => {
  test("is the same for the same window and different for any change to it", () => {
    const key = llmCacheKey(request);
    expect(llmCacheKey({ items: [...request.items] })).toBe(key);
    expect(llmCacheKey({ items: [{ i: 0, text: "Hello!" }, request.items[1]!] })).not.toBe(key);
    expect(llmCacheKey({ items: [request.items[0]!] })).not.toBe(key);
    expect(
      llmCacheKey({ items: [{ ...request.items[0]!, kind: "code" }, request.items[1]!] }),
    ).not.toBe(key);
  });

  test("includes the prompt version and the model", () => {
    expect(llmCacheKey(request, { promptVersion: "2" })).not.toBe(llmCacheKey(request));
    expect(llmCacheKey(request, { model: "other" })).not.toBe(llmCacheKey(request));
  });
});

describe("CachingRewriter (record / replay)", () => {
  test("the first call records, the second replays without asking the rewriter", async () => {
    const dir = tempDir();
    const inner = new CountingRewriter();
    const cached = new CachingRewriter(inner, new RecordingStore(dir));
    expect(await cached.rewrite(request, new AbortController().signal)).toEqual({
      "0": "Hello.",
      "1": "",
    });
    expect(await cached.rewrite(request, new AbortController().signal)).toEqual({
      "0": "Hello.",
      "1": "",
    });
    expect(inner.calls).toBe(1);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  test("a recording survives a restart", async () => {
    const dir = tempDir();
    await new CachingRewriter(new CountingRewriter(), new RecordingStore(dir)).rewrite(
      request,
      new AbortController().signal,
    );
    const fresh = new CountingRewriter();
    await new CachingRewriter(fresh, new RecordingStore(dir)).rewrite(
      request,
      new AbortController().signal,
    );
    expect(fresh.calls).toBe(0);
  });

  test("a failure is not recorded", async () => {
    const dir = tempDir();
    const cached = new CachingRewriter(new CountingRewriter("fail"), new RecordingStore(dir));
    await expect(cached.rewrite(request, new AbortController().signal)).rejects.toThrow(
      "claude exploded",
    );
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("ReplayRewriter", () => {
  test("answers only from recordings and never from a live call", async () => {
    const dir = tempDir();
    const store = new RecordingStore(dir);
    await new CachingRewriter(new CountingRewriter(), store).rewrite(
      request,
      new AbortController().signal,
    );
    const replay = new ReplayRewriter(store);
    expect(await replay.rewrite(request, new AbortController().signal)).toEqual({
      "0": "Hello.",
      "1": "",
    });
    await expect(
      replay.rewrite({ items: [{ i: 0, text: "Never recorded." }] }, new AbortController().signal),
    ).rejects.toBeInstanceOf(NoRecordingError);
  });
});

describe("normalizeOutput (what the live model actually returned)", () => {
  test("values wrapped in literal quotes are unwrapped, so a quoted empty string is empty", () => {
    expect(normalizeOutput({ "0": '""', "1": '"Dr. Lind kept the light."', "2": "plain" })).toEqual(
      {
        "0": "",
        "1": "Dr. Lind kept the light.",
        "2": "plain",
      },
    );
  });

  test("ignores entries that are not an index mapped to a string", () => {
    expect(normalizeOutput({ "0": "ok", x: "no", "1": 5, "-1": "no" } as never)).toEqual({
      "0": "ok",
    });
  });

  test("not an object is an error", () => {
    expect(() => normalizeOutput("nope" as never)).toThrow();
    expect(() => normalizeOutput(null as never)).toThrow();
  });
});
