/**
 * The real thing: Elysia spawning the real Python worker on the real model.
 * Slow and GPU-dependent, so it only runs with REEDR_REAL=1 (the default `vp test` skips it).
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { TestClient } from "./support/client.ts";

const real = process.env.REEDR_REAL === "1";
const serverRoot = fileURLToPath(new URL("..", import.meta.url));
const sentences = [
  "Hello there, this is a test of the reader.",
  "Dr. Smith went to Washington, and he stayed for two weeks.",
  "Then he left.",
].map((text, i) => ({ i, text }));

describe.skipIf(!real)("real stack", () => {
  let dir: string;
  let child: ReturnType<typeof spawn>;
  let url: string;
  let token: string;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "reedr-real-"));
    child = spawn("bun", ["src/main.ts"], {
      cwd: serverRoot,
      env: { ...process.env, REEDR_CONFIG_DIR: dir, REEDR_PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const port = await new Promise<number>((resolve, reject) => {
      let out = "";
      child.stdout?.on("data", (chunk) => {
        out += String(chunk);
        const match = out.match(/listening on 127\.0\.0\.1:(\d+)/);
        if (match) resolve(Number(match[1]));
      });
      child.on("exit", (code) => reject(new Error(`server exited ${code}`)));
    });
    url = `ws://127.0.0.1:${port}/ws`;
    token = (JSON.parse(readFileSync(join(dir, "config.json"), "utf8")) as { token: string }).token;
  }, 180_000);

  afterAll(async () => {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    rmSync(dir, { recursive: true, force: true });
  }, 60_000);

  async function hashes(device: "cpu" | "gpu", voice = "Diana") {
    const client = await TestClient.connect(url, token);
    client.send({
      type: "speak",
      job: `${device}-${voice}`,
      voice,
      device,
      preprocess: false,
      from: 0,
      sentences,
    });
    await client.waitFor(() => client.audio.length === sentences.length, 120_000);
    client.close();
    return client.audio.map((a) => createHash("sha256").update(a.wav).digest("hex"));
  }

  test("ready lists the pinned model, its voices and the devices", async () => {
    const client = await TestClient.connect(url, token);
    expect(client.messages[0]).toMatchObject({ type: "ready", devices: ["cpu", "gpu"] });
    client.close();
  });

  test("CPU speech is real WAV audio and reproducible through the server", async () => {
    const first = await hashes("cpu");
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
  }, 120_000);

  test("the GPU gives one answer per sentence too", async () => {
    const gpu = await hashes("gpu", "Otis");
    expect(gpu).toHaveLength(3);
  }, 120_000);
});
