/**
 * End to end in a real Chromium: the built extension, the real service worker and offscreen document,
 * real <audio> playback, against the real Elysia server with the fake worker.
 *
 * Needs a Chromium build (Playwright's, found in ~/.cache/ms-playwright) and runs only with REEDR_E2E=1.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext, type Page, type Worker } from "playwright-core";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { startServer, type RunningServer } from "../../../server/tests/support/server.ts";

const enabled = process.env.REEDR_E2E === "1";
const extensionRoot = fileURLToPath(new URL("../..", import.meta.url));
const dist = join(extensionRoot, "dist");

function chromiumPath(): string {
  const base = join(homedir(), ".cache/ms-playwright");
  const dirs = readdirSync(base)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const dir of dirs) {
    const candidate = join(base, dir, "chrome-linux64/chrome");
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("no Playwright Chromium found");
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!enabled)("extension in Chromium", () => {
  let server: RunningServer;
  let context: BrowserContext;
  let worker: Worker;
  let extensionId: string;
  let control: Page;
  let profile: string;

  const session = async () =>
    (await worker.evaluate(async () => (await chrome.storage.session.get("session")).session)) as {
      player: { phase: string; current: number; session: number; offscreen: string };
      notice: { message: string } | null;
    };
  const action = (a: Record<string, unknown>) =>
    control.evaluate(
      (message) => chrome.runtime.sendMessage({ target: "background", action: message }),
      a,
    );
  const until = async (condition: () => Promise<boolean>, what: string, timeoutMs = 15_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await condition()) return;
      await sleep(100);
    }
    throw new Error(`timed out waiting for ${what}; session: ${JSON.stringify(await session())}`);
  };
  const offscreenOpen = async () =>
    (await worker.evaluate(
      async () =>
        (await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT" as never] }))
          .length,
    )) > 0;

  beforeAll(async () => {
    execFileSync("vp", ["build"], { cwd: extensionRoot, stdio: "ignore" });
    server = await startServer({ fake: { delayMs: 20 } });
    profile = mkdtempSync(join(tmpdir(), "reedr-chrome-"));
    context = await chromium.launchPersistentContext(profile, {
      executablePath: chromiumPath(),
      headless: false,
      args: [
        "--headless=new",
        "--no-sandbox",
        `--disable-extensions-except=${dist}`,
        `--load-extension=${dist}`,
      ],
    });
    worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    extensionId = new URL(worker.url()).host;
    await worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
      serverUrl: server.url,
      token: server.token,
      voice: "Diana",
      speed: 3,
      aiCleanup: false,
      deviceByServer: {},
    });
    control = await context.newPage();
    await control.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  }, 60_000);

  afterAll(async () => {
    await context?.close();
    await server?.stop();
    rmSync(profile, { recursive: true, force: true });
  });

  test("the options page saves the server settings and tests the connection", async () => {
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);
    await options.getByLabel("Server address").fill(server.url);
    await options.getByLabel("Token").fill("wrong-token");
    await options.getByRole("button", { name: "Test connection" }).click();
    await options.getByText("The server rejected the token.").waitFor();
    await options.getByLabel("Token").fill(server.token);
    await options.getByRole("button", { name: "Test connection" }).click();
    await options.getByText(/Connected to kitten-tts-2-mini/).waitFor();
    await options.getByRole("button", { name: "Save" }).click();
    await options.getByText("Saved").waitFor();
    const stored = await worker.evaluate(
      async () => (await chrome.storage.local.get("settings")).settings,
    );
    expect(stored).toMatchObject({ serverUrl: server.url, token: server.token });
    if (process.env.REEDR_SHOTS)
      await options.screenshot({ path: join(process.env.REEDR_SHOTS, "options.png") });
    await options.close();
    // later tests use a fast speed so the fake audio finishes quickly
    await worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
      serverUrl: server.url,
      token: server.token,
      voice: "Diana",
      speed: 3,
      aiCleanup: false,
      deviceByServer: {},
    });
  }, 60_000);

  test("the popup shows the player and what the server offers", async () => {
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 340, height: 640 });
    await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
    await popup.getByText("Ready").first().waitFor();
    await popup.getByRole("button", { name: "Read aloud" }).waitFor();
    await popup.getByText("Clean up text with AI").waitFor();
    await popup.getByText("AI cleanup unavailable on this server.").waitFor(); // the fake server has no LLM
    if (process.env.REEDR_SHOTS)
      await popup.screenshot({ path: join(process.env.REEDR_SHOTS, "popup.png") });
    await popup.close();
  }, 60_000);

  test("reads a selection to the end and tidies up", async () => {
    await action({
      type: "read",
      text: "This is the first sentence. This is the second one. And a third.",
      tabId: null,
    });
    await until(async () => (await session()).player.phase === "playing", "playback to start");
    expect(await offscreenOpen()).toBe(true);
    await until(async () => (await session()).player.phase === "idle", "the reading to finish");
    await until(async () => !(await offscreenOpen()), "the offscreen document to close");
    const calls = await server.calls();
    expect(calls.map((c) => c.text)).toEqual([
      "This is the first sentence.",
      "This is the second one.",
      "And a third.",
    ]);
  }, 60_000);

  test("pause and resume keep their place", async () => {
    await action({
      type: "read",
      text: "Alpha one two three. Beta one two three. Gamma one two three.",
      tabId: null,
    });
    await until(async () => (await session()).player.phase === "playing", "playback to start");
    await action({ type: "pause" });
    await until(async () => (await session()).player.phase === "paused", "pause");
    const at = (await session()).player.current;
    await sleep(500);
    expect((await session()).player.current).toBe(at);
    await action({ type: "resume" });
    await until(async () => (await session()).player.phase === "idle", "the reading to finish");
  }, 60_000);

  test("survives the offscreen document being closed during a pause", async () => {
    await action({
      type: "read",
      text: "One two three four. Five six seven eight. Nine ten eleven twelve.",
      tabId: null,
    });
    await until(async () => (await session()).player.phase === "playing", "playback to start");
    await action({ type: "pause" });
    await until(async () => (await session()).player.phase === "paused", "pause");
    const at = (await session()).player.current;
    // What Chrome does after about 30 seconds of silence: the document is simply gone, and nobody is told.
    await worker.evaluate(() => chrome.offscreen.closeDocument());
    expect(await offscreenOpen()).toBe(false);
    await action({ type: "resume" }); // the service worker finds the document missing and recovers
    await until(async () => (await session()).player.phase === "playing", "playback to resume");
    expect((await session()).player.current).toBeGreaterThanOrEqual(at);
    await until(async () => (await session()).player.phase === "idle", "the reading to finish");
  }, 60_000);

  test("a wrong token is reported, not retried forever", async () => {
    await worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
      serverUrl: server.url,
      token: "wrong",
      voice: "Diana",
      speed: 3,
      aiCleanup: false,
      deviceByServer: {},
    });
    await action({ type: "read", text: "This will not be spoken.", tabId: null });
    await until(async () => (await session()).player.phase === "error", "an error");
    expect((await session()).notice?.message).toMatch(/token/i);
    await action({ type: "stop" });
  }, 60_000);
});
