import { describe, expect, test } from "vite-plus/test";
import { initialPlayerState, type PlayerState } from "@reedr/core";
import { emptySession, type Session } from "../src/background/controller.ts";
import { describePlayer } from "../src/lib/view-model.ts";

const session = (player: Partial<PlayerState>, extra: Partial<Session> = {}): Session => ({
  ...emptySession(),
  player: { ...initialPlayerState(1), ...player },
  ...extra,
});

describe("describePlayer", () => {
  test("idle: only reading can start", () => {
    const view = describePlayer(emptySession());
    expect(view).toMatchObject({ status: "idle", label: "Ready", position: null });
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
    expect(view).toMatchObject({
      status: "buffering",
      label: "Buffering…",
      position: "Sentence 4 of 12",
    });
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
    expect(view).toMatchObject({
      status: "playing",
      label: "Playing",
      position: "Sentence 1 of 12",
    });
    expect(view.can.prev).toBe(false); // already at the first sentence
  });

  test("the last sentence cannot go forward", () => {
    const view = describePlayer(session({ phase: "playing", total: 3, current: 2 }));
    expect(view.can.next).toBe(false);
    expect(view.can.prev).toBe(true);
  });

  test("paused can resume", () => {
    const view = describePlayer(session({ phase: "paused", total: 5, current: 1 }));
    expect(view).toMatchObject({ status: "paused", label: "Paused" });
    expect(view.can).toMatchObject({ pause: false, resume: true, stop: true });
  });

  test("an error shows its message and can be stopped or retried", () => {
    const view = describePlayer(
      session(
        { phase: "error", error: "The server rejected the token." },
        { notice: { level: "error", message: "The server rejected the token." } },
      ),
    );
    expect(view).toMatchObject({ status: "error", label: "Problem" });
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
});
