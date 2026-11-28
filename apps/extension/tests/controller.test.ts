import { describe, expect, test } from "vite-plus/test";
import { initialPlayerState } from "@reedr/core";
import {
  Controller,
  emptySession,
  type Platform,
  type Session,
} from "../src/background/controller.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/lib/settings.ts";
import type { ContentMessage, OffscreenCommand } from "../src/lib/messages.ts";

class FakePlatform implements Platform {
  session: Session = emptySession();
  settings: Settings = { ...DEFAULT_SETTINGS, token: "secret", voice: "Otis" };
  offscreen: OffscreenCommand[] = [];
  tab: { tabId: number; message: ContentMessage }[] = [];
  calls: string[] = [];
  existing = false;
  /** What the content script would extract from a tab. */
  extraction: {
    text: string;
    blocks: { kind: "code" | "table"; start: number; end: number; raw: string }[];
  } | null = null;
  extracted: { tabId: number; mode: string }[] = [];
  /** Simulates Chrome having closed the offscreen document behind our back. */
  gone = false;

  async loadSession() {
    return structuredClone(this.session);
  }
  async saveSession(session: Session) {
    this.session = structuredClone(session);
  }
  async loadSettings() {
    return this.settings;
  }
  async ensureOffscreen() {
    this.calls.push("ensureOffscreen");
    this.gone = false;
    return this.existing ? ("existing" as const) : ("created" as const);
  }
  async extract(tabId: number, mode: "auto" | "selection" | "page") {
    this.extracted.push({ tabId, mode });
    return this.extraction;
  }
  async hasOffscreen() {
    return !this.gone;
  }
  async closeOffscreen() {
    this.calls.push("closeOffscreen");
  }
  async toOffscreen(command: OffscreenCommand) {
    this.offscreen.push(command);
  }
  async toTab(tabId: number, message: ContentMessage) {
    this.tab.push({ tabId, message });
  }
}

const speakOf = (p: FakePlatform) =>
  p.offscreen.find((c) => c.type === "send" && c.message.type === "speak");

describe("Controller: reading a selection", () => {
  test("read brings up the offscreen document, then connects with the saved settings", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "Hello there. How are you?", tabId: 7 });
    expect(platform.calls).toEqual(["ensureOffscreen"]);
    expect(platform.offscreen).toEqual([]); // waiting for the document to say it is ready

    await controller.report({ type: "ready" });
    // Offscreen documents cannot read chrome.storage, so the speed travels with the connection.
    expect(platform.offscreen).toEqual([
      { type: "setSpeed", rate: 1 },
      { type: "connect", url: "ws://127.0.0.1:18026/ws", token: "secret" },
    ]);
  });

  test("once connected it speaks the frozen document with the chosen voice and device", async () => {
    const platform = new FakePlatform();
    platform.settings = {
      ...platform.settings,
      aiCleanup: true,
      deviceByServer: { "ws://127.0.0.1:18026/ws": "gpu" },
    };
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "Hello there. How are you?", tabId: 7 });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    expect(speakOf(platform)).toEqual({
      type: "send",
      message: {
        type: "speak",
        job: "r1.0",
        voice: "Otis",
        device: "gpu",
        preprocess: true,
        from: 0,
        sentences: [
          { i: 0, text: "Hello there." },
          { i: 1, text: "How are you?" },
        ],
      },
    });
  });

  test("audio starts the sentence, and 'started' highlights it in the tab", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "Hello there. How are you?", tabId: 7 });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.0", i: 0, part: 0, last: true },
    });
    expect(platform.offscreen.at(-1)).toEqual({ type: "startSentence", i: 0 });
    await controller.report({ type: "event", event: { type: "sentenceStarted", i: 0 } });
    expect(platform.tab).toEqual([{ tabId: 7, message: { type: "highlight", source: 0 } }]);
    expect(platform.session.player.phase).toBe("playing");
  });

  test("finishing the last sentence closes the offscreen document", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "Only one.", tabId: null });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.0", i: 0, part: 0, last: true },
    });
    await controller.report({ type: "event", event: { type: "sentenceStarted", i: 0 } });
    await controller.report({ type: "event", event: { type: "sentenceEnded", i: 0 } });
    expect(platform.calls).toEqual(["ensureOffscreen", "closeOffscreen"]);
    expect(platform.session.player.phase).toBe("idle");
    expect(platform.offscreen).toContainEqual({
      type: "send",
      message: { type: "played", job: "r1.0", i: 0 },
    });
  });

  test("an offscreen document that already exists is treated as ready", async () => {
    const platform = new FakePlatform();
    platform.existing = true;
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "Hello there.", tabId: null });
    expect(platform.offscreen.map((c) => c.type)).toEqual(["setSpeed", "connect"]);
  });

  test("nothing speakable is reported, not started", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "🎉🎉", tabId: 3 });
    expect(platform.calls).toEqual([]);
    expect(platform.session.player.phase).toBe("idle");
    expect(platform.session.notice).toEqual({
      level: "notice",
      message: "There is nothing to read here.",
    });
  });
});

describe("Controller: reading a tab through its content script", () => {
  test("readTab extracts, freezes the result and starts reading it", async () => {
    const platform = new FakePlatform();
    platform.extraction = { text: "From the page. Second one.", blocks: [] };
    const controller = new Controller(platform);
    await controller.action({ type: "readTab", tabId: 4, mode: "auto" });
    expect(platform.extracted).toEqual([{ tabId: 4, mode: "auto" }]);
    expect(platform.calls).toEqual(["ensureOffscreen"]);
    expect(platform.session.tabId).toBe(4);
    expect(platform.session.document?.sentences.map((x) => x.text)).toEqual([
      "From the page.",
      "Second one.",
    ]);
  });

  test("when there is nothing to read the user is told, and nothing starts", async () => {
    const platform = new FakePlatform();
    platform.extraction = null;
    const controller = new Controller(platform);
    await controller.action({ type: "readTab", tabId: 4, mode: "auto" });
    expect(platform.calls).toEqual([]);
    expect(platform.session.notice?.message).toMatch(/nothing to read/i);
  });

  test("code and table blocks are announced to the server with the sentences that make them up", async () => {
    const platform = new FakePlatform();
    const text = "Before it.\n\nThere is a code block here.\n\nAfter it.";
    platform.extraction = {
      text,
      blocks: [{ kind: "code", start: 12, end: 39, raw: "lamp.on();" }],
    };
    const controller = new Controller(platform);
    await controller.action({ type: "readTab", tabId: 1, mode: "page" });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    expect(speakOf(platform)).toMatchObject({
      message: {
        blocks: [{ kind: "code", sentences: [{ i: 1, text: "lamp.on();" }] }],
      },
    });
  });

  test("jumpSource moves to the sentence that came from that point in the page", async () => {
    const platform = new FakePlatform();
    platform.extraction = { text: "One here. 🎉🎉. Three here. Four here.", blocks: [] };
    const controller = new Controller(platform);
    await controller.action({ type: "readTab", tabId: 1, mode: "page" });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    platform.offscreen.length = 0;
    await controller.action({ type: "jumpSource", source: 3 }); // segmenter sentence 3 is "Four here."
    expect(platform.session.player.current).toBe(2);
    expect(platform.offscreen).toContainEqual({
      type: "send",
      message: { type: "seek", job: "r1.0", i: 2 },
    });
  });

  test("jumpSource onto a sentence that is not spoken (an emoji line) lands on the next spoken one", async () => {
    const platform = new FakePlatform();
    platform.extraction = { text: "One here. 🎉🎉. Three here. Four here.", blocks: [] };
    const controller = new Controller(platform);
    await controller.action({ type: "readTab", tabId: 1, mode: "page" });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.action({ type: "jumpSource", source: 1 });
    expect(platform.session.player.current).toBe(1); // "Three here."
  });
});

describe("Controller: settings that change the audio", () => {
  async function playing(aiCleanup = false) {
    const platform = new FakePlatform();
    platform.settings = { ...platform.settings, aiCleanup };
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "One here. Two here. Three here.", tabId: 1 });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.0", i: 0, part: 0, last: true },
    });
    await controller.report({ type: "event", event: { type: "sentenceStarted", i: 0 } });
    platform.offscreen.length = 0;
    return { platform, controller };
  }

  test("a new voice, device or AI setting restarts from the current sentence with the new settings", async () => {
    const { platform, controller } = await playing();
    platform.settings = {
      ...platform.settings,
      voice: "Diana",
      deviceByServer: { "ws://127.0.0.1:18026/ws": "cpu" },
    };
    await controller.action({ type: "settingsChanged" });
    expect(platform.offscreen.map((c) => c.type)).toEqual([
      "stopAudio",
      "dropAudio",
      "send",
      "send",
    ]);
    expect(platform.offscreen.at(-2)).toEqual({
      type: "send",
      message: { type: "cancel", job: "r1.0" },
    });
    expect(speakOf(platform)).toMatchObject({
      message: { job: "r1.1", voice: "Diana", device: "cpu", from: 0 },
    });
  });

  test("with nothing being read a settings change does nothing", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "settingsChanged" });
    expect(platform.offscreen).toEqual([]);
  });

  test("the server's capabilities, as reported on connect, are kept for the player", async () => {
    const { platform, controller } = await playing();
    await controller.report({
      type: "server",
      info: {
        engine: "e",
        voices: ["Diana", "Otis"],
        devices: ["cpu"],
        llm: false,
        exact: { cpu: true, gpu: null },
      },
    });
    expect(platform.session.server).toMatchObject({
      voices: ["Diana", "Otis"],
      devices: ["cpu"],
      llm: false,
    });
  });

  test("with AI cleanup on, a restart sends the whole starting window as context", async () => {
    const platform = new FakePlatform();
    platform.settings = { ...platform.settings, aiCleanup: true };
    platform.extraction = {
      text: Array.from({ length: 9 }, (_, i) => `Sentence number ${i} here.`).join(" "),
      blocks: [],
    };
    const controller = new Controller(platform);
    await controller.action({ type: "readTab", tabId: 1, mode: "page" });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.action({ type: "jump", i: 7 });
    await controller.report({ type: "event", event: { type: "disconnected" } });
    await controller.report({ type: "event", event: { type: "connected" } });
    const speaks = platform.offscreen.filter(
      (c) => c.type === "send" && c.message.type === "speak",
    );
    const last = speaks.at(-1) as { message: { from: number; sentences: { i: number }[] } };
    expect(last.message.from).toBe(7);
    expect([...new Set(last.message.sentences.map((s) => s.i))]).toEqual([5, 6, 7, 8]);
  });
});

describe("Controller: controls", () => {
  async function playing() {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "One here. Two here. Three here.", tabId: 1 });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.0", i: 0, part: 0, last: true },
    });
    await controller.report({ type: "event", event: { type: "sentenceStarted", i: 0 } });
    platform.offscreen.length = 0;
    return { platform, controller };
  }

  test("pause and resume reach the audio queue", async () => {
    const { platform, controller } = await playing();
    await controller.action({ type: "pause" });
    expect(platform.offscreen).toEqual([{ type: "pauseAudio" }]);
    await controller.action({ type: "resume" });
    expect(platform.offscreen.at(-1)).toEqual({ type: "resumeAudio" });
  });

  test("stop cancels the job, stops the audio and closes the document", async () => {
    const { platform, controller } = await playing();
    await controller.action({ type: "stop" });
    expect(platform.offscreen).toEqual([
      { type: "stopAudio" },
      { type: "send", message: { type: "cancel", job: "r1.0" } },
    ]);
    expect(platform.calls.at(-1)).toBe("closeOffscreen");
    expect(platform.tab.at(-1)).toEqual({ tabId: 1, message: { type: "clearHighlight" } });
  });

  test("a server notice is kept for the popup and shown in the tab", async () => {
    const { platform, controller } = await playing();
    await controller.report({
      type: "event",
      event: { type: "notice", job: "r1.0", message: "AI cleanup unavailable" },
    });
    expect(platform.session.notice).toEqual({ level: "notice", message: "AI cleanup unavailable" });
    expect(platform.tab.at(-1)).toEqual({
      tabId: 1,
      message: { type: "notice", level: "notice", message: "AI cleanup unavailable" },
    });
  });

  test("speed is passed to the audio queue", async () => {
    const { platform, controller } = await playing();
    await controller.action({ type: "setSpeed", rate: 1.5 });
    expect(platform.offscreen).toEqual([{ type: "setSpeed", rate: 1.5 }]);
  });
});

describe("Controller: Chrome closes the offscreen document after about 30 seconds of silence", () => {
  async function pausedLongAgo() {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "One here. Two here. Three here.", tabId: 1 });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.0", i: 0, part: 0, last: true },
    });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.0", i: 1, part: 0, last: true },
    });
    await controller.report({ type: "event", event: { type: "sentenceStarted", i: 0 } });
    await controller.report({ type: "event", event: { type: "sentenceEnded", i: 0 } });
    await controller.report({ type: "event", event: { type: "sentenceStarted", i: 1 } });
    await controller.action({ type: "pause" });
    platform.gone = true; // nobody tells the service worker
    platform.offscreen.length = 0;
    platform.calls.length = 0;
    return { platform, controller };
  }

  test("resume notices the document is gone, recreates it and speaks again from the current sentence", async () => {
    const { platform, controller } = await pausedLongAgo();
    await controller.action({ type: "resume" });
    expect(platform.calls).toEqual(["ensureOffscreen"]);
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    expect(speakOf(platform)).toMatchObject({ message: { job: "r1.1", from: 1 } });
    await controller.report({
      type: "event",
      event: { type: "audio", job: "r1.1", i: 1, part: 0, last: true },
    });
    expect(platform.offscreen.at(-1)).toEqual({ type: "startSentence", i: 1 });
  });

  test("the document saying it is closing is enough on its own", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "One here. Two here.", tabId: 1 });
    await controller.report({ type: "ready" });
    await controller.report({ type: "event", event: { type: "connected" } });
    platform.calls.length = 0;
    await controller.report({ type: "closed" });
    expect(platform.session.player.offscreen).toBe("opening");
    expect(platform.calls).toEqual(["ensureOffscreen"]); // playing, so it recovers by itself
  });

  test("a healthy document is left alone", async () => {
    const { platform, controller } = await pausedLongAgo();
    platform.gone = false;
    await controller.action({ type: "resume" });
    expect(platform.calls).toEqual([]);
  });
});

describe("Controller: the service worker can be killed at any time", () => {
  test("a fresh controller on the same stored session carries on", async () => {
    const platform = new FakePlatform();
    const first = new Controller(platform);
    await first.action({ type: "read", text: "One here. Two here.", tabId: 1 });
    await first.report({ type: "ready" });
    // The service worker dies here; a new one wakes for the next event.
    const second = new Controller(platform);
    await second.report({ type: "event", event: { type: "connected" } });
    expect(speakOf(platform)).toMatchObject({ message: { job: "r1.0", from: 0 } });
    expect(platform.session.player.session).toBe(1);
  });

  test("events delivered at the same time are applied one after another", async () => {
    const platform = new FakePlatform();
    const controller = new Controller(platform);
    await controller.action({ type: "read", text: "One here. Two here.", tabId: 1 });
    await Promise.all([
      controller.report({ type: "ready" }),
      controller.report({ type: "event", event: { type: "connected" } }),
      controller.report({
        type: "event",
        event: { type: "audio", job: "r1.0", i: 0, part: 0, last: true },
      }),
    ]);
    expect(platform.session.player.buffered).toEqual([0]);
    expect(platform.offscreen.map((c) => c.type)).toEqual([
      "setSpeed",
      "connect",
      "send",
      "startSentence",
    ]);
  });

  test("the initial session is idle", () => {
    expect(emptySession().player).toEqual(initialPlayerState());
  });
});
