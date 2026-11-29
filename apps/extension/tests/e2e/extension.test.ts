/**
 * End to end in a real Chromium: the built extension, the real service worker and offscreen document,
 * real <audio> playback, against the real Elysia server with the fake worker.
 *
 * Needs a Chromium build (Playwright's, found in ~/.cache/ms-playwright) and runs only with REEDR_E2E=1.
 */
import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext, type Page, type Worker } from "playwright-core";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { RecordingStore, llmCacheKey } from "../../../server/src/llm/cache.ts";
import { startServer, type RunningServer } from "../../../server/tests/support/server.ts";
import golden from "../golden/article.json" with { type: "json" };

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
    await options.getByRole("textbox", { name: "Server" }).fill(server.url);
    await options.getByRole("textbox", { name: "Token" }).fill("wrong-token");
    await options.getByRole("button", { name: "Test" }).click();
    // Short on screen ("Wrong token"); the full message is the pill's accessible name.
    await options.getByRole("alert", { name: /rejected the token/ }).waitFor();
    await expect(options.getByRole("alert").textContent()).resolves.toBe("Wrong token");
    await options.getByRole("textbox", { name: "Token" }).fill(server.token);
    await options.getByRole("button", { name: "Test" }).click();
    const connected = options.getByRole("status").filter({ hasText: "Connected" });
    await connected.waitFor();
    await expect(connected.getAttribute("title")).resolves.toMatch(/^kitten-tts-2-mini/);
    // The voices the server offers can be picked once it answered.
    await options.getByRole("radio", { name: "Otis" }).waitFor();
    await options.getByRole("button", { name: "Save" }).click();
    await options.getByRole("button", { name: "Saved" }).waitFor();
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
    await popup.getByRole("button", { name: "Read aloud" }).waitFor();
    await popup.getByRole("button", { name: "Speed 3.0×" }).waitFor();
    await popup.getByRole("button", { name: "Settings" }).click();
    const ai = popup.getByRole("switch", { name: "Clean up text with AI" });
    await ai.waitFor();
    // The fake server has no LLM, and it has a GPU.
    await expect(ai.isDisabled()).resolves.toBe(true);
    await expect(popup.getByRole("radio", { name: "Auto (GPU)" }).isEnabled()).resolves.toBe(true);
    await popup.getByRole("button", { name: "Back" }).click();
    await popup.getByRole("button", { name: /^Voice/ }).click();
    await popup.getByRole("radio", { name: "Diana" }).waitFor();
    await expect(
      popup.getByRole("radio", { name: "Diana" }).getAttribute("aria-checked"),
    ).resolves.toBe("true");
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

  describe("on a real web page", () => {
    let site: Server;
    let pageUrl: string;
    let page: Page;
    let pageTabId: number;

    const highlighted = () =>
      page.evaluate(() => {
        const highlight = (
          CSS as unknown as { highlights: Map<string, Iterable<Range>> }
        ).highlights.get("reedr-current");
        return highlight ? [...highlight].map((range) => range.toString()).join("") : null;
      });
    const playerPhase = async () => (await session()).player.phase;
    const player = () => page.getByRole("region", { name: "reedr player" });

    beforeAll(async () => {
      site = createServer((_request, response) => {
        response.setHeader("content-type", "text/html");
        response.end(readFileSync(join(extensionRoot, "tests/fixtures/pages/article.html")));
      });
      await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
      pageUrl = `http://127.0.0.1:${(site.address() as { port: number }).port}/`;
    });
    afterAll(() => site?.close());
    beforeAll(async () => {
      await worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
        serverUrl: server.url,
        token: server.token,
        voice: "Diana",
        speed: 3,
        aiCleanup: false,
        showSelectionWidget: true,
        deviceByServer: {},
      });
    });

    async function openPage() {
      page = await context.newPage();
      await page.setViewportSize({ width: 900, height: 500 });
      await page.goto(pageUrl);
      await page.bringToFront();
      pageTabId = (await worker.evaluate(
        async () => (await chrome.tabs.query({ active: true })).at(0)?.id,
      )) as number;
      // The content script announces itself by mounting its host element.
      await page.waitForFunction(() => document.getElementById("reedr-root") !== null);
    }

    test("selecting text shows a Listen button; pressing it reads the selection with a highlight that follows", async () => {
      await openPage();
      await page.getByText("Every evening she climbed 214 steps.").first().click({ clickCount: 3 });
      const listen = page.getByRole("button", { name: "Listen to the selection" });
      await listen.waitFor();
      if (process.env.REEDR_SHOTS)
        await page.screenshot({ path: join(process.env.REEDR_SHOTS, "widget.png") });
      await listen.click();
      await player().waitFor();
      await until(
        async () => (await highlighted()) === "Every evening she climbed 214 steps.",
        "the first sentence to be highlighted",
      );
      if (process.env.REEDR_SHOTS)
        await page.screenshot({ path: join(process.env.REEDR_SHOTS, "reading.png") });
      await until(
        async () => (await highlighted())?.includes("keeps me honest") ?? false,
        "the highlight to move on",
      );
      await until(async () => (await playerPhase()) === "idle", "the selection to finish");
      await player().waitFor({ state: "detached" });
      expect(await highlighted()).toBeNull();
      await page.close();
    }, 60_000);

    test("no listen button for text being edited; the button goes once pressed", async () => {
      await openPage();
      await page.evaluate(() => {
        const area = document.createElement("textarea");
        area.value = "Some text being written in a form.";
        const editor = document.createElement("div");
        editor.contentEditable = "true";
        editor.id = "editor";
        editor.textContent = "A draft in a rich text editor.";
        document.body.prepend(area, editor);
      });
      const listen = page.getByRole("button", { name: "Listen to the selection" });
      await page.locator("textarea").click({ clickCount: 3 });
      await sleep(300);
      expect(await listen.isVisible()).toBe(false);
      await page.locator("#editor").click({ clickCount: 3 });
      await sleep(300);
      expect(await listen.isVisible()).toBe(false);
      await page.getByText("Storms were the hard part.").click({ clickCount: 3 });
      await listen.waitFor();
      await listen.click();
      await player().waitFor();
      expect(await listen.isVisible()).toBe(false);
      await action({ type: "stop" });
      await page.close();
    }, 60_000);

    test("navigating the tab away stops the reading and leaves no player behind", async () => {
      await openPage();
      await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
      await player().waitFor();
      await until(async () => (await highlighted()) !== null, "reading to start");
      await page.goto(pageUrl + "?next");
      await page.waitForFunction(() => document.getElementById("reedr-root") !== null);
      await until(async () => (await playerPhase()) === "idle", "the reading to stop");
      expect(await player().isVisible()).toBe(false);
      await page.close();
    }, 60_000);

    test("with nothing selected it reads the article, highlights each sentence, and the player steps back and forward", async () => {
      await openPage();
      await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
      await until(
        async () =>
          (await highlighted()) === "Dr. Mara Lind kept the light at Cape Orrin for 31 years.",
        "the first sentence",
      );
      await player().getByRole("button", { name: "Pause" }).click();
      await until(async () => (await playerPhase()) === "paused", "pause");
      await player().getByRole("button", { name: "Next sentence" }).click();
      await until(
        async () => (await highlighted())?.startsWith("She was, by all accounts") ?? false,
        "the next sentence",
      );
      await player().getByRole("button", { name: "Previous sentence" }).click();
      await until(
        async () => (await highlighted())?.startsWith("Dr. Mara Lind") ?? false,
        "the previous sentence",
      );
      await player().getByRole("button", { name: "Resume" }).click();
      await until(async () => (await playerPhase()) === "playing", "resume");
      await action({ type: "stop" });
      await until(async () => (await highlighted()) === null, "the highlight to clear");
      await page.close();
    }, 60_000);

    test("clicking a sentence jumps to it", async () => {
      await openPage();
      await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
      await until(async () => (await highlighted()) !== null, "reading to start");
      await player().getByRole("button", { name: "Pause" }).click();
      // Click at the start of the paragraph, which is inside its first sentence.
      await page.getByText("Storms were the hard part.").click({ position: { x: 12, y: 8 } });
      await until(async () => (await highlighted()) === "Storms were the hard part.", "the jump");
      await action({ type: "stop" });
      await page.close();
    }, 60_000);

    test("the page is frozen when reading starts: text added afterwards is not read", async () => {
      await openPage();
      await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
      await until(async () => (await highlighted()) !== null, "reading to start");
      await page.evaluate(() => {
        const p = document.createElement("p");
        p.textContent = "A late addition nobody asked for.";
        document.querySelector("article")!.append(p);
      });
      await until(async () => (await playerPhase()) === "idle", "the reading to finish");
      const spoken = (await server.calls()).map((c) => c.text);
      expect(spoken).not.toContain("A late addition nobody asked for.");
      expect(spoken).toContain(
        "When she retired, the town gave her a brass telescope, a cake in the shape of the tower, and a standing invitation to climb the stairs whenever she wished.",
      );
      await page.close();
    }, 60_000);

    test("code and tables are spoken as one short line and highlighted as a whole block; the page scrolls to follow", async () => {
      await openPage();
      // Record every highlight the page shows (the line is short, so sample often).
      await page.evaluate(() => {
        const seen = new Set<string>();
        (window as unknown as { __seen: Set<string> }).__seen = seen;
        setInterval(() => {
          const h = (CSS as unknown as { highlights: Map<string, Iterable<Range>> }).highlights.get(
            "reedr-current",
          );
          if (h) seen.add([...h].map((r) => r.toString()).join(""));
        }, 10);
      });
      await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
      await until(
        async () => (await page.evaluate(() => window.scrollY)) > 100,
        "the page to scroll along",
      );
      await until(async () => (await playerPhase()) === "idle", "the reading to finish");
      const seen = await page.evaluate(() => [
        ...(window as unknown as { __seen: Set<string> }).__seen,
      ]);
      expect(seen).toContain("lamp.on();\nlamp.rotate(30);");
      expect(seen.some((text) => text.includes("Year") && text.includes("412"))).toBe(true);
      const document_ = ((await session()) as unknown as { document: unknown }).document as {
        sentences: { text: string }[];
        blocks: { kind: string }[];
      };
      expect(document_.sentences.map((s) => s.text)).toContain("There is a code block here.");
      expect(document_.blocks.map((b) => b.kind)).toEqual(["code", "table"]);
      await page.close();
    }, 90_000);

    describe("player settings and AI cleanup", () => {
      let other: RunningServer;
      let llmDir: string;
      const settingsFor = (url: string, token: string, extra: Record<string, unknown> = {}) => ({
        serverUrl: url,
        token,
        voice: "Diana",
        speed: 3,
        aiCleanup: false,
        showSelectionWidget: true,
        deviceByServer: {},
        ...extra,
      });
      const useServer = (running: RunningServer, extra: Record<string, unknown> = {}) =>
        worker.evaluate(
          (settings) => chrome.storage.local.set({ settings }),
          settingsFor(running.url, running.token, extra),
        );

      beforeAll(async () => {
        llmDir = mkdtempSync(join(tmpdir(), "reedr-e2e-llm-"));
        // The first window of the article (sentences 0-4): the AI empties sentence 1 and rewrites sentence 0.
        const items = golden.sentences.slice(0, 5).map((text, i) => ({ i, text }));
        new RecordingStore(llmDir).putSync(llmCacheKey({ items }), {
          items,
          output: {
            "0": "Doctor Mara Lind kept the light at Cape Orrin for thirty-one years.",
            "1": "",
            "2": items[2]!.text,
            "3": items[3]!.text,
            "4": items[4]!.text,
          },
        });
      });
      afterAll(async () => {
        await other?.stop();
        rmSync(llmDir, { recursive: true, force: true });
        await useServer(server);
      });

      test("changing the voice in the player restarts from the current sentence; the GPU is greyed out when the server has none", async () => {
        other = await startServer({
          fake: { devices: ["cpu"], delayMs: 150 },
          llm: { mode: "replay", dir: llmDir },
        });
        await useServer(other, { speed: 1 });
        await openPage();
        await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
        await player().waitFor();
        await until(async () => (await highlighted()) !== null, "reading to start");
        await player()
          .getByRole("button", { name: /^Voice/ })
          .click();
        const voices = page.getByRole("dialog", { name: "Voice" });
        await voices.getByRole("radio", { name: "Otis" }).click();
        await until(
          async () => (await other.calls()).some((c) => c.voice === "Otis"),
          "speech in the new voice",
        );
        const before = await highlighted();
        expect(before).not.toBeNull();
        await player().getByRole("button", { name: "Settings" }).click();
        const settings = page.getByRole("dialog", { name: "Settings" });
        await expect(
          settings.getByRole("radio", { name: "GPU unavailable" }).isDisabled(),
        ).resolves.toBe(true);
        await expect(settings.getByRole("radio", { name: "Auto (CPU)" }).isEnabled()).resolves.toBe(
          true,
        );
        await settings.getByRole("radio", { name: "CPU", exact: true }).click();
        await page.keyboard.press("Escape");
        await settings.waitFor({ state: "detached" });
        const stored = (await worker.evaluate(
          async () => (await chrome.storage.local.get("settings")).settings,
        )) as { voice: string; deviceByServer: Record<string, string> };
        expect(stored.voice).toBe("Otis");
        expect(stored.deviceByServer[other.url]).toBe("cpu");
        if (process.env.REEDR_SHOTS)
          await page.screenshot({ path: join(process.env.REEDR_SHOTS, "player-settings.png") });
        await action({ type: "stop" });
        await page.close();
      }, 90_000);

      test("with AI cleanup on, skipped sentences are never highlighted, and a window with no recording falls back with a notice", async () => {
        await useServer(other, { aiCleanup: true });
        await openPage();
        await page.evaluate(() => {
          const seen = new Set<string>();
          (window as unknown as { __seen: Set<string> }).__seen = seen;
          setInterval(() => {
            const h = (
              CSS as unknown as { highlights: Map<string, Iterable<Range>> }
            ).highlights.get("reedr-current");
            if (h) seen.add([...h].map((r) => r.toString()).join(""));
          }, 10);
        });
        await action({ type: "readTab", tabId: pageTabId, mode: "auto" });
        await page
          .getByRole("status", { name: /AI cleanup unavailable/ })
          .waitFor({ timeout: 20_000 });
        await until(
          async () => (await playerPhase()) === "idle" || (await playerPhase()) === "playing",
          "reading under way",
          20_000,
        );
        const seen = await page.evaluate(() => [
          ...(window as unknown as { __seen: Set<string> }).__seen,
        ]);
        expect(seen).toContain("Dr. Mara Lind kept the light at Cape Orrin for 31 years.");
        expect(seen.some((text) => text.startsWith("She was, by all accounts"))).toBe(false);
        expect((await other.calls()).map((c) => c.text)).toContain(
          "Doctor Mara Lind kept the light at Cape Orrin for thirty-one years.",
        );
        await action({ type: "stop" });
        await page.close();
      }, 90_000);
    });
  });
});
