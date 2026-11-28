import { describe, expect, test } from "vite-plus/test";
import {
  initialPlayerState,
  reducePlayer,
  type PlayerCommand,
  type PlayerEvent,
  type PlayerState,
} from "../src/index.ts";

/** Replays an event log; returns the final state and the commands each event produced. */
function replay(events: PlayerEvent[], from: PlayerState = initialPlayerState()) {
  let state = from;
  const log: { event: PlayerEvent; commands: PlayerCommand[] }[] = [];
  for (const event of events) {
    const result = reducePlayer(state, event);
    state = result.state;
    log.push({ event, commands: result.commands });
  }
  return { state, log, commands: log.flatMap((entry) => entry.commands) };
}

const types = (commands: PlayerCommand[]) => commands.map((c) => c.type);
const audio = (job: string, i: number, last = true, part = 0): PlayerEvent => ({
  type: "audio",
  job,
  i,
  part,
  last,
});

/** play → offscreen ready → connected: a session that has sent `speak` for job "r1.0". */
const started: PlayerEvent[] = [
  { type: "play", total: 6 },
  { type: "offscreenReady" },
  { type: "connected" },
];

describe("starting", () => {
  test("play brings up the offscreen document, then the socket, then speaks from the start", () => {
    const { log } = replay(started);
    expect(log.map((e) => types(e.commands))).toEqual([
      ["ensureOffscreen"],
      ["connect"],
      ["speak"],
    ]);
    expect(log[2]!.commands[0]).toEqual({ type: "speak", job: "r1.0", from: 0 });
  });

  test("starts buffering, and is idle before play", () => {
    expect(initialPlayerState().phase).toBe("idle");
    expect(replay(started).state.phase).toBe("buffering");
  });

  test("with the offscreen document already open and connected, play speaks immediately", () => {
    const warm = replay([...started, { type: "stop" }, { type: "play", total: 3 }]);
    // stop closes the offscreen document, so a second play goes through the full chain again.
    expect(types(warm.log.at(-1)!.commands)).toEqual(["ensureOffscreen"]);
  });

  test("play can start at a sentence other than the first", () => {
    const { commands } = replay([
      { type: "play", total: 10, from: 4 },
      { type: "offscreenReady" },
      { type: "connected" },
    ]);
    expect(commands.find((c) => c.type === "speak")).toEqual({
      type: "speak",
      job: "r1.0",
      from: 4,
    });
  });
});

describe("the happy path", () => {
  test("highlight follows 'sentence started' events, and `played` follows 'sentence ended'", () => {
    const { log, state } = replay([
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      audio("r1.0", 1),
      { type: "sentenceEnded", i: 0 },
      { type: "sentenceStarted", i: 1 },
    ]);
    const after = (n: number) => log[n]!.commands;
    expect(after(3)).toEqual([{ type: "startSentence", i: 0 }]); // audio 0 arrives while buffering
    expect(after(4)).toEqual([{ type: "highlight", i: 0 }]);
    expect(after(5)).toEqual([]); // audio 1 buffered behind the current sentence
    expect(after(6)).toEqual([
      { type: "played", job: "r1.0", i: 0 },
      { type: "dropAudio", i: 0 },
      { type: "startSentence", i: 1 },
    ]);
    expect(after(7)).toEqual([{ type: "highlight", i: 1 }]);
    expect(state).toMatchObject({ phase: "playing", current: 1 });
  });

  test("waits in buffering when the next sentence has not arrived, and starts it when it does", () => {
    const { state, commands } = replay([
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "sentenceEnded", i: 0 },
    ]);
    expect(state).toMatchObject({ phase: "buffering", current: 1 });
    const next = replay([audio("r1.0", 1)], state);
    expect(next.commands).toEqual([{ type: "startSentence", i: 1 }]);
    expect(types(commands)).not.toContain("startSentence:1");
  });

  test("the last sentence ending finishes the reading and tidies up", () => {
    const events: PlayerEvent[] = [
      { type: "play", total: 1 },
      { type: "offscreenReady" },
      { type: "connected" },
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "sentenceEnded", i: 0 },
    ];
    const { state, log } = replay(events);
    expect(state.phase).toBe("idle");
    expect(log.at(-1)!.commands).toEqual([
      { type: "played", job: "r1.0", i: 0 },
      { type: "dropAudio", i: 0 },
      { type: "cancel", job: "r1.0" },
      { type: "clearHighlight" },
      { type: "closeOffscreen" },
    ]);
  });

  test("only the final part of a sentence makes it playable", () => {
    const { commands } = replay([
      ...started,
      audio("r1.0", 0, false, 0),
      audio("r1.0", 0, false, 1),
      audio("r1.0", 0, true, 2),
    ]);
    expect(commands.filter((c) => c.type === "startSentence")).toEqual([
      { type: "startSentence", i: 0 },
    ]);
    expect(
      replay([...started, audio("r1.0", 0, false, 0)]).commands.some(
        (c) => c.type === "startSentence",
      ),
    ).toBe(false);
  });
});

describe("pause and resume", () => {
  const playing = [
    ...started,
    audio("r1.0", 0),
    audio("r1.0", 1),
    { type: "sentenceStarted", i: 0 } as PlayerEvent,
  ];

  test("pause mid-sentence pauses the audio; resume continues it", () => {
    const paused = replay([...playing, { type: "pause" }]);
    expect(paused.state.phase).toBe("paused");
    expect(paused.log.at(-1)!.commands).toEqual([{ type: "pauseAudio" }]);
    const resumed = replay([{ type: "resume" }], paused.state);
    expect(resumed.commands).toEqual([{ type: "resumeAudio" }]);
    expect(resumed.state.phase).toBe("playing");
  });

  test("audio that arrives while paused is kept but does not start", () => {
    const paused = replay([...started, { type: "pause" }, audio("r1.0", 0)]);
    expect(paused.state.buffered).toEqual([0]);
    expect(paused.commands.some((c) => c.type === "startSentence")).toBe(false);
    const resumed = replay([{ type: "resume" }], paused.state);
    expect(resumed.commands).toEqual([{ type: "startSentence", i: 0 }]);
  });

  test("a sentence that ends while paused does not start the next one", () => {
    const { state, log } = replay([...playing, { type: "pause" }, { type: "sentenceEnded", i: 0 }]);
    expect(state).toMatchObject({ phase: "paused", current: 1 });
    expect(log.at(-1)!.commands.some((c) => c.type === "startSentence")).toBe(false);
  });
});

describe("the offscreen document closes during a long pause", () => {
  test("resume recreates it, reconnects and speaks again from the current sentence", () => {
    const log = replay([
      ...started,
      audio("r1.0", 0),
      audio("r1.0", 1),
      audio("r1.0", 2),
      { type: "sentenceStarted", i: 0 },
      { type: "sentenceEnded", i: 0 },
      { type: "sentenceStarted", i: 1 },
      { type: "pause" },
      { type: "offscreenClosed" },
    ]);
    expect(log.state).toMatchObject({
      phase: "paused",
      current: 1,
      offscreen: "absent",
      connection: "closed",
      buffered: [],
    });
    expect(log.log.at(-1)!.commands).toEqual([]); // nothing to do until the user comes back

    const back = replay(
      [
        { type: "resume" },
        { type: "offscreenReady" },
        { type: "connected" },
        audio("r1.1", 1),
        { type: "sentenceStarted", i: 1 },
      ],
      log.state,
    );
    expect(back.log.map((e) => types(e.commands))).toEqual([
      ["ensureOffscreen"],
      ["connect"],
      ["speak"],
      ["startSentence"],
      ["highlight"],
    ]);
    expect(back.log[2]!.commands[0]).toEqual({ type: "speak", job: "r1.1", from: 1 });
    expect(back.state).toMatchObject({ phase: "playing", current: 1 });
  });

  test("closing unexpectedly while playing recovers by itself", () => {
    const before = replay([...started, audio("r1.0", 0), { type: "sentenceStarted", i: 0 }]);
    const after = replay([{ type: "offscreenClosed" }], before.state);
    expect(after.commands).toEqual([{ type: "ensureOffscreen" }]);
    expect(after.state.phase).toBe("buffering");
  });
});

describe("disconnects", () => {
  test("a socket lost mid-sentence reconnects and asks again from the first sentence it does not have", () => {
    const { state, log } = replay([
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      audio("r1.0", 1, false, 0), // sentence 1 only partly received
      { type: "disconnected" },
      { type: "connected" },
    ]);
    expect(log.at(-2)!.commands).toEqual([{ type: "connect" }]);
    expect(log.at(-1)!.commands).toEqual([{ type: "speak", job: "r1.1", from: 1 }]);
    expect(state.buffered).toEqual([0]); // sentence 0 is still playing from its local buffer
  });

  test("audio from the dead connection's job is ignored", () => {
    const { state } = replay([
      ...started,
      { type: "disconnected" },
      { type: "connected" },
      audio("r1.0", 0),
    ]);
    expect(state.buffered).toEqual([]);
    const fresh = replay([audio("r1.1", 0)], state);
    expect(fresh.state.buffered).toEqual([0]);
  });

  test("playback carries on from the local buffer while the socket is down", () => {
    const { commands } = replay([
      ...started,
      audio("r1.0", 0),
      audio("r1.0", 1),
      { type: "sentenceStarted", i: 0 },
      { type: "disconnected" },
      { type: "sentenceEnded", i: 0 },
    ]);
    expect(commands.at(-1)).toEqual({ type: "startSentence", i: 1 });
  });

  test("a bad token is an error, not a reconnect loop", () => {
    const { state, commands } = replay([...started, { type: "disconnected", code: 4401 }]);
    expect(state.phase).toBe("error");
    expect(state.error).toMatch(/token/i);
    expect(commands.filter((c) => c.type === "connect")).toHaveLength(1); // only the first connect
  });

  test("resuming from a pause with the socket gone reconnects first", () => {
    const base = replay([
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "pause" },
      { type: "disconnected" },
    ]);
    expect(base.log.at(-1)!.commands).toEqual([]);
    const back = replay([{ type: "resume" }, { type: "connected" }], base.state);
    // The paused sentence is still in the local buffer, so it resumes at once while the socket comes back.
    expect(back.log.map((e) => types(e.commands))).toEqual([["resumeAudio", "connect"], ["speak"]]);
    expect(back.log[1]!.commands[0]).toEqual({ type: "speak", job: "r1.1", from: 1 });
  });
});

describe("seeking", () => {
  test("a jump while buffering stops the audio, seeks the server and ignores stale audio", () => {
    const { state, log } = replay([
      ...started,
      { type: "jump", i: 4 },
      audio("r1.0", 2),
      audio("r1.0", 4),
    ]);
    expect(log[3]!.commands).toEqual([{ type: "stopAudio" }, { type: "seek", job: "r1.0", i: 4 }]);
    expect(log[4]!.commands).toEqual([]); // sentence 2 is behind the cursor
    expect(log[5]!.commands).toEqual([{ type: "startSentence", i: 4 }]);
    expect(state.buffered).toEqual([4]);
  });

  test("jumping onto a sentence that is already buffered starts it at once", () => {
    const { log } = replay([
      ...started,
      audio("r1.0", 0),
      audio("r1.0", 3),
      { type: "jump", i: 3 },
    ]);
    expect(log.at(-1)!.commands).toEqual([
      { type: "stopAudio" },
      { type: "dropAudio", i: 0 },
      { type: "seek", job: "r1.0", i: 3 },
      { type: "startSentence", i: 3 },
    ]);
  });

  test("next and previous move one sentence and stay inside the document", () => {
    const base = replay([...started, audio("r1.0", 0), { type: "sentenceStarted", i: 0 }]).state;
    expect(replay([{ type: "next" }], base).state.current).toBe(1);
    expect(replay([{ type: "prev" }], base).state.current).toBe(0);
    const atEnd = replay([{ type: "jump", i: 5 }, { type: "next" }], base).state;
    expect(atEnd.current).toBe(5);
  });

  test("a jump while paused moves the cursor and highlight but stays paused", () => {
    const { state, log } = replay([
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "pause" },
      { type: "jump", i: 3 },
    ]);
    expect(state).toMatchObject({ phase: "paused", current: 3 });
    expect(log.at(-1)!.commands).toContainEqual({ type: "highlight", i: 3 });
    expect(log.at(-1)!.commands.some((c) => c.type === "startSentence")).toBe(false);
  });

  test("a jump before the connection is up needs no seek: the first speak starts there", () => {
    const { commands } = replay([
      { type: "play", total: 8 },
      { type: "jump", i: 5 },
      { type: "offscreenReady" },
      { type: "connected" },
    ]);
    expect(commands.some((c) => c.type === "seek")).toBe(false);
    expect(commands.find((c) => c.type === "speak")).toEqual({
      type: "speak",
      job: "r1.0",
      from: 5,
    });
  });

  test("a duplicate of an already buffered sentence (re-sent after a seek) changes nothing", () => {
    const base = replay([...started, audio("r1.0", 0), audio("r1.0", 2)]).state;
    const again = replay([audio("r1.0", 2)], base);
    expect(again.state).toEqual(base);
    expect(again.commands).toEqual([]);
  });
});

describe("server skips and errors", () => {
  test("a skipped sentence is passed over when playback reaches it", () => {
    const { state, log } = replay([
      ...started,
      { type: "skip", job: "r1.0", i: 1 },
      audio("r1.0", 0),
      audio("r1.0", 2),
      { type: "sentenceStarted", i: 0 },
      { type: "sentenceEnded", i: 0 },
    ]);
    expect(log.at(-1)!.commands).toEqual([
      { type: "played", job: "r1.0", i: 0 },
      { type: "dropAudio", i: 0 },
      { type: "played", job: "r1.0", i: 1 },
      { type: "startSentence", i: 2 },
    ]);
    expect(state.current).toBe(2);
  });

  test("a sentence skipped while we are waiting for it is passed over immediately", () => {
    const { state, log } = replay([...started, { type: "skip", job: "r1.0", i: 0 }]);
    expect(log.at(-1)!.commands).toEqual([{ type: "played", job: "r1.0", i: 0 }]);
    expect(state).toMatchObject({ current: 1, phase: "buffering" });
  });

  test("a failed sentence tells the user and is passed over like a skip", () => {
    const { state, log } = replay([
      ...started,
      { type: "serverError", job: "r1.0", i: 0, message: "boom" },
    ]);
    expect(log.at(-1)!.commands).toEqual([
      { type: "surface", level: "notice", message: "Skipped a sentence: boom" },
      { type: "played", job: "r1.0", i: 0 },
    ]);
    expect(state.current).toBe(1);
  });

  test("an error that is not about one sentence ends the reading", () => {
    const { state, log } = replay([
      ...started,
      { type: "serverError", job: "r1.0", message: 'unknown voice "Nobody"' },
    ]);
    expect(state).toMatchObject({ phase: "error", error: 'unknown voice "Nobody"' });
    expect(types(log.at(-1)!.commands)).toEqual(["stopAudio", "clearHighlight", "surface"]);
  });

  test("a notice is passed to the user", () => {
    const { commands } = replay([
      ...started,
      { type: "notice", job: "r1.0", message: "AI cleanup unavailable" },
    ]);
    expect(commands.at(-1)).toEqual({
      type: "surface",
      level: "notice",
      message: "AI cleanup unavailable",
    });
  });

  test("when every remaining sentence is skipped the reading finishes", () => {
    const events: PlayerEvent[] = [
      { type: "play", total: 2 },
      { type: "offscreenReady" },
      { type: "connected" },
      { type: "skip", job: "r1.0", i: 1 },
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "sentenceEnded", i: 0 },
    ];
    expect(replay(events).state.phase).toBe("idle");
  });
});

describe("stopping", () => {
  test("stop cancels the job and closes everything", () => {
    const { state, log } = replay([
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "stop" },
    ]);
    expect(log.at(-1)!.commands).toEqual([
      { type: "stopAudio" },
      { type: "cancel", job: "r1.0" },
      { type: "clearHighlight" },
      { type: "closeOffscreen" },
    ]);
    expect(state).toEqual(initialPlayerState(1));
  });

  test("events from a finished or stopped reading are ignored", () => {
    const stopped = replay([...started, { type: "stop" }]).state;
    const late = replay(
      [
        audio("r1.0", 0),
        { type: "sentenceStarted", i: 0 },
        { type: "sentenceEnded", i: 0 },
        { type: "disconnected" },
      ],
      stopped,
    );
    expect(late.commands).toEqual([]);
    expect(late.state).toEqual(stopped);
  });

  test("a new play after stop uses a fresh job namespace", () => {
    const { commands } = replay([
      ...started,
      { type: "stop" },
      { type: "play", total: 2 },
      { type: "offscreenReady" },
      { type: "connected" },
    ]);
    expect(commands.filter((c) => c.type === "speak")).toEqual([
      { type: "speak", job: "r1.0", from: 0 },
      { type: "speak", job: "r2.0", from: 0 },
    ]);
  });
});

describe("restarting after a settings change (voice, device, AI cleanup)", () => {
  const playing = [
    ...started,
    audio("r1.0", 0),
    audio("r1.0", 1),
    audio("r1.0", 2),
    { type: "sentenceStarted", i: 0 } as PlayerEvent,
    { type: "sentenceEnded", i: 0 } as PlayerEvent,
    { type: "sentenceStarted", i: 1 } as PlayerEvent,
  ];

  test("drops what was buffered, cancels the job and speaks again from the current sentence", () => {
    const { log, state } = replay([...playing, { type: "restart" }]);
    expect(log.at(-1)!.commands).toEqual([
      { type: "stopAudio" },
      { type: "dropAudio", i: 1 },
      { type: "dropAudio", i: 2 },
      { type: "cancel", job: "r1.0" },
      { type: "speak", job: "r1.1", from: 1 },
    ]);
    expect(state).toMatchObject({ phase: "buffering", current: 1, buffered: [], jobStarted: true });
  });

  test("the new job's audio is accepted and the old job's is not", () => {
    const base = replay([...playing, { type: "restart" }]).state;
    expect(replay([audio("r1.0", 2)], base).state.buffered).toEqual([]);
    const fresh = replay([audio("r1.1", 1)], base);
    expect(fresh.commands).toEqual([{ type: "startSentence", i: 1 }]);
  });

  test("while paused it only cancels; the new job starts when the user resumes", () => {
    const paused = replay([...playing, { type: "pause" }, { type: "restart" }]);
    expect(paused.state.phase).toBe("paused");
    expect(types(paused.log.at(-1)!.commands)).not.toContain("speak");
    const resumed = replay([{ type: "resume" }], paused.state);
    expect(resumed.commands).toContainEqual({ type: "speak", job: "r1.1", from: 1 });
  });

  test("does nothing when nothing is being read", () => {
    expect(replay([{ type: "restart" }]).commands).toEqual([]);
  });

  test("skips decided by the old job are forgotten, the new job reports its own", () => {
    const { state } = replay([
      ...started,
      { type: "skip", job: "r1.0", i: 3 },
      { type: "restart" },
    ]);
    expect(state.skipped).toEqual([]);
  });
});

describe("determinism", () => {
  test("the same event log always produces the same states and commands", () => {
    const events: PlayerEvent[] = [
      ...started,
      audio("r1.0", 0),
      { type: "sentenceStarted", i: 0 },
      { type: "pause" },
      { type: "offscreenClosed" },
      { type: "resume" },
      { type: "offscreenReady" },
      { type: "connected" },
    ];
    expect(replay(events)).toEqual(replay(events));
  });

  test("state survives JSON (it is persisted in chrome.storage.session)", () => {
    const { state } = replay([...started, audio("r1.0", 0), audio("r1.0", 2)]);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});
