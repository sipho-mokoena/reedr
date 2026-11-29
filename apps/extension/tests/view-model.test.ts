import { describe, expect, test } from "vite-plus/test";
import { initialPlayerState, type PlayerState } from "@reedr/core";
import { emptySession, type Session } from "../src/background/controller.ts";
import { describePlayer, readsTab } from "../src/lib/view-model.ts";

const session = (player: Partial<PlayerState>, extra: Partial<Session> = {}): Session => ({
  ...emptySession(),
  player: { ...initialPlayerState(1), ...player },
  ...extra,
});

describe("describePlayer", () => {
  test("idle: only reading can start", () => {
    const view = describePlayer(emptySession());
    expect(view).toMatchObject({ status: "idle", progress: null, wordsLeft: 0 });
    expect(view.can).toEqual({
      read: true,
      pause: false,
      resume: false,
      stop: false,
      prev: false,
      next: false,
    });
  });

  test("a missing session is idle", () => {
    expect(describePlayer(null).status).toBe("idle");
  });

  test("buffering: shows progress, can pause and stop", () => {
    const view = describePlayer(session({ phase: "buffering", total: 12, current: 3 }));
    expect(view).toMatchObject({ status: "buffering", progress: { current: 3, total: 12 } });
    expect(view.can).toMatchObject({
      read: true,
      pause: true,
      resume: false,
      stop: true,
      prev: true,
      next: true,
    });
  });

  test("playing", () => {
    const view = describePlayer(session({ phase: "playing", total: 12, current: 0 }));
    expect(view).toMatchObject({ status: "playing", progress: { current: 0, total: 12 } });
    expect(view.can.prev).toBe(false); // already at the first sentence
  });

  test("the last sentence cannot go forward", () => {
    const view = describePlayer(session({ phase: "playing", total: 3, current: 2 }));
    expect(view.can.next).toBe(false);
    expect(view.can.prev).toBe(true);
  });

  test("paused can resume", () => {
    const view = describePlayer(session({ phase: "paused", total: 5, current: 1 }));
    expect(view).toMatchObject({ status: "paused" });
    expect(view.can).toMatchObject({ pause: false, resume: true, stop: true });
  });

  test("an error shows its message and can be stopped or retried", () => {
    const view = describePlayer(
      session(
        { phase: "error", error: "The server rejected the token." },
        { notice: { level: "error", message: "The server rejected the token." } },
      ),
    );
    expect(view).toMatchObject({ status: "error", progress: null });
    expect(view.notice).toEqual({ level: "error", message: "The server rejected the token." });
    expect(view.can).toMatchObject({ read: true, stop: true, pause: false });
  });

  test("a notice is shown alongside normal playback", () => {
    const view = describePlayer(
      session(
        { phase: "playing", total: 2 },
        { notice: { level: "notice", message: "AI cleanup unavailable" } },
      ),
    );
    expect(view.status).toBe("playing");
    expect(view.notice?.message).toBe("AI cleanup unavailable");
  });

  test("words left count from the current sentence to the end (for the time-left estimate)", () => {
    const document = {
      id: "d",
      blocks: [],
      sentences: [
        { i: 0, source: 0, text: "One two three." },
        { i: 1, source: 1, text: "Four five." },
        { i: 2, source: 2, text: "  Six,   seven - eight! " },
      ],
    };
    expect(
      describePlayer(session({ phase: "playing", total: 3, current: 1 }, { document })).wordsLeft,
    ).toBe(5);
    expect(
      describePlayer(session({ phase: "paused", total: 3, current: 0 }, { document })).wordsLeft,
    ).toBe(8);
    expect(
      describePlayer(session({ phase: "idle", total: 3, current: 0 }, { document })).wordsLeft,
    ).toBe(0);
  });
});

describe("readsTab: whether a tab is the one being read", () => {
  test("only the tab the reading belongs to, and only while it is active or failed", () => {
    expect(readsTab(session({ phase: "playing", total: 2 }, { tabId: 7 }), 7)).toBe(true);
    expect(readsTab(session({ phase: "error" }, { tabId: 7 }), 7)).toBe(true);
    expect(readsTab(session({ phase: "playing", total: 2 }, { tabId: 8 }), 7)).toBe(false);
    expect(readsTab(session({ phase: "idle" }, { tabId: 7 }), 7)).toBe(false);
    expect(readsTab(null, 7)).toBe(false);
  });
});
