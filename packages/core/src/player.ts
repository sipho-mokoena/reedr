/**
 * The player as a pure state machine: (state, event) -> (state, commands).
 *
 * It owns no timers, sockets or audio. The service worker feeds it events (user actions, WebSocket
 * messages, "sentence i started/ended playing" from the audio queue, offscreen-document lifecycle) and
 * carries out the commands it returns. State is plain JSON so it can live in chrome.storage.session.
 *
 * Highlighting is driven only by `sentenceStarted` events, never by a clock.
 */

export type Phase = "idle" | "buffering" | "playing" | "paused" | "error";

export interface PlayerState {
  phase: Phase;
  /** Counts readings; part of every job id so late messages from an old reading cannot leak in. */
  session: number;
  /** Counts server jobs within a reading (a new one after every reconnect). */
  attempt: number;
  total: number;
  /** The sentence being played, or waited for. */
  current: number;
  /** Sentences completely received and held in the audio buffer, ascending. */
  buffered: number[];
  /** Sentences the server skipped or failed; passed over when reached. */
  skipped: number[];
  offscreen: "absent" | "opening" | "open";
  connection: "closed" | "connecting" | "open";
  /** Whether `speak` has been sent for the current attempt. */
  jobStarted: boolean;
  /** Whether the current sentence has started playing (so it can be resumed rather than restarted). */
  midSentence: boolean;
  error: string | null;
}

export type PlayerEvent =
  | { type: "play"; total: number; from?: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "jump"; i: number }
  | { type: "next" }
  | { type: "prev" }
  /** A setting that changes the audio (voice, device, AI cleanup) changed: carry on from here with the new one. */
  | { type: "restart" }
  | { type: "offscreenReady" }
  | { type: "offscreenClosed" }
  | { type: "connected" }
  | { type: "disconnected"; code?: number }
  | { type: "audio"; job: string; i: number; part: number; last: boolean }
  | { type: "skip"; job: string; i: number }
  | { type: "serverError"; job: string; i?: number; message: string }
  | { type: "notice"; job: string; message: string }
  | { type: "sentenceStarted"; i: number }
  | { type: "sentenceEnded"; i: number };

export type PlayerCommand =
  | { type: "ensureOffscreen" }
  | { type: "closeOffscreen" }
  | { type: "connect" }
  | { type: "speak"; job: string; from: number }
  | { type: "seek"; job: string; i: number }
  | { type: "played"; job: string; i: number }
  | { type: "cancel"; job: string }
  | { type: "startSentence"; i: number }
  | { type: "pauseAudio" }
  | { type: "resumeAudio" }
  | { type: "stopAudio" }
  | { type: "dropAudio"; i: number }
  | { type: "highlight"; i: number }
  | { type: "clearHighlight" }
  | { type: "surface"; level: "notice" | "error"; message: string };

export interface PlayerResult {
  state: PlayerState;
  commands: PlayerCommand[];
}

export const BAD_TOKEN_CLOSE = 4401;

export function initialPlayerState(session = 0): PlayerState {
  return {
    phase: "idle",
    session,
    attempt: 0,
    total: 0,
    current: 0,
    buffered: [],
    skipped: [],
    offscreen: "absent",
    connection: "closed",
    jobStarted: false,
    midSentence: false,
    error: null,
  };
}

export const jobId = (s: PlayerState): string => `r${s.session}.${s.attempt}`;

const active = (s: PlayerState) => s.phase !== "idle" && s.phase !== "error";
const insert = (list: number[], i: number) =>
  list.includes(i) ? list : [...list, i].sort((a, b) => a - b);

/** The first sentence at or after the cursor that is neither held locally nor skipped. */
function firstMissing(s: PlayerState): number | null {
  for (let i = s.current; i < s.total; i++)
    if (!s.buffered.includes(i) && !s.skipped.includes(i)) return i;
  return null;
}

/** Brings up whatever is missing between "the user wants to listen" and "the server is speaking". */
function proceed(state: PlayerState, commands: PlayerCommand[]): PlayerState {
  if (!active(state) || state.phase === "paused") return state;
  let s = state;
  if (s.offscreen === "absent") {
    commands.push({ type: "ensureOffscreen" });
    return { ...s, offscreen: "opening" };
  }
  if (s.offscreen === "opening") return s;
  if (s.connection === "closed") {
    commands.push({ type: "connect" });
    return { ...s, connection: "connecting" };
  }
  if (s.connection === "open" && !s.jobStarted) {
    const from = firstMissing(s);
    if (from !== null) commands.push({ type: "speak", job: jobId(s), from });
    s = { ...s, jobStarted: true };
  }
  return s;
}

function finish(s: PlayerState, commands: PlayerCommand[]): PlayerState {
  if (s.jobStarted) commands.push({ type: "cancel", job: jobId(s) });
  commands.push({ type: "clearHighlight" }, { type: "closeOffscreen" });
  return initialPlayerState(s.session);
}

/** Moves the cursor past `i`, passing over skipped sentences, and starts the next one if it is ready. */
function advance(state: PlayerState, from: number, commands: PlayerCommand[]): PlayerState {
  let next = from + 1;
  while (next < state.total && state.skipped.includes(next)) {
    commands.push({ type: "played", job: jobId(state), i: next });
    next++;
  }
  if (next >= state.total) return finish(state, commands);
  const s: PlayerState = { ...state, current: next, midSentence: false };
  if (s.phase === "paused") return s;
  if (s.buffered.includes(next)) commands.push({ type: "startSentence", i: next });
  return { ...s, phase: "buffering" };
}

/** If the sentence we are waiting for is skipped, move on. */
function settle(state: PlayerState, commands: PlayerCommand[]): PlayerState {
  if (state.phase !== "buffering" || !state.skipped.includes(state.current)) return state;
  commands.push({ type: "played", job: jobId(state), i: state.current });
  return advance(state, state.current, commands);
}

function resetConnection(s: PlayerState): PlayerState {
  return {
    ...s,
    connection: "closed",
    jobStarted: false,
    attempt: s.jobStarted ? s.attempt + 1 : s.attempt,
  };
}

function seekTo(state: PlayerState, target: number, commands: PlayerCommand[]): PlayerState {
  const i = Math.max(0, Math.min(state.total - 1, target));
  if (i === state.current) return state;
  commands.push({ type: "stopAudio" });
  for (const held of state.buffered) if (held < i) commands.push({ type: "dropAudio", i: held });
  if (state.jobStarted) commands.push({ type: "seek", job: jobId(state), i });
  let s: PlayerState = {
    ...state,
    current: i,
    midSentence: false,
    buffered: state.buffered.filter((held) => held >= i),
    skipped: state.skipped.filter((skipped) => skipped >= i),
  };
  if (s.phase === "paused") {
    commands.push({ type: "highlight", i });
    return s;
  }
  if (s.buffered.includes(i)) commands.push({ type: "startSentence", i });
  s = { ...s, phase: "buffering" };
  return settle(s, commands);
}

export function reducePlayer(state: PlayerState, event: PlayerEvent): PlayerResult {
  const commands: PlayerCommand[] = [];
  const result = (next: PlayerState): PlayerResult => ({ state: next, commands });
  const stale = (job: string) => !active(state) || !state.jobStarted || job !== jobId(state);

  switch (event.type) {
    case "play": {
      if (event.total <= 0) return result(state);
      let base = initialPlayerState(state.session + 1);
      if (state.phase !== "idle") {
        // Restarting: drop the old reading but keep the offscreen document and socket we already have.
        commands.push({ type: "stopAudio" });
        if (state.jobStarted) commands.push({ type: "cancel", job: jobId(state) });
        commands.push({ type: "clearHighlight" });
        base = { ...base, offscreen: state.offscreen, connection: state.connection };
      }
      const from = Math.max(0, Math.min(event.total - 1, event.from ?? 0));
      return result(
        proceed({ ...base, phase: "buffering", total: event.total, current: from }, commands),
      );
    }

    case "stop": {
      if (state.phase === "idle") return result(state);
      commands.push({ type: "stopAudio" });
      if (state.jobStarted) commands.push({ type: "cancel", job: jobId(state) });
      commands.push({ type: "clearHighlight" }, { type: "closeOffscreen" });
      return result(initialPlayerState(state.session));
    }

    case "pause": {
      if (state.phase !== "playing" && state.phase !== "buffering") return result(state);
      commands.push({ type: "pauseAudio" });
      return result({ ...state, phase: "paused" });
    }

    case "resume": {
      if (state.phase !== "paused") return result(state);
      let s: PlayerState = { ...state, phase: "buffering" };
      if (s.offscreen === "open" && s.midSentence) {
        commands.push({ type: "resumeAudio" });
        s = { ...s, phase: "playing" };
      } else if (
        s.offscreen === "open" &&
        s.buffered.includes(s.current) &&
        s.connection === "open"
      ) {
        commands.push({ type: "startSentence", i: s.current });
      }
      return result(settle(proceed(s, commands), commands));
    }

    case "jump":
      return result(active(state) ? seekTo(state, event.i, commands) : state);
    case "next":
      return result(active(state) ? seekTo(state, state.current + 1, commands) : state);
    case "prev":
      return result(active(state) ? seekTo(state, state.current - 1, commands) : state);

    case "restart": {
      if (!active(state)) return result(state);
      commands.push({ type: "stopAudio" });
      for (const held of state.buffered) commands.push({ type: "dropAudio", i: held });
      if (state.jobStarted) commands.push({ type: "cancel", job: jobId(state) });
      const s: PlayerState = {
        ...state,
        buffered: [],
        skipped: [],
        midSentence: false,
        jobStarted: false,
        attempt: state.jobStarted ? state.attempt + 1 : state.attempt,
        phase: state.phase === "paused" ? "paused" : "buffering",
      };
      return result(proceed(s, commands));
    }

    case "offscreenReady":
      if (!active(state)) return result(state);
      return result(proceed({ ...state, offscreen: "open" }, commands));

    case "offscreenClosed": {
      if (!active(state)) return result(state);
      // Everything the document held (audio, socket) is gone. Come back lazily if paused.
      const s: PlayerState = {
        ...resetConnection(state),
        offscreen: "absent",
        buffered: [],
        midSentence: false,
      };
      return result(proceed(s.phase === "paused" ? s : { ...s, phase: "buffering" }, commands));
    }

    case "connected":
      if (!active(state)) return result(state);
      return result(proceed({ ...state, connection: "open" }, commands));

    case "disconnected": {
      if (!active(state)) return result(state);
      const s = resetConnection(state);
      if (event.code === BAD_TOKEN_CLOSE) {
        const message = "The server rejected the token. Check it in the reedr options.";
        commands.push(
          { type: "stopAudio" },
          { type: "clearHighlight" },
          { type: "surface", level: "error", message },
        );
        return result({ ...s, phase: "error", error: message });
      }
      return result(s.offscreen === "open" ? proceed(s, commands) : s);
    }

    case "audio": {
      if (stale(event.job) || !event.last) return result(state);
      if (event.i < state.current || state.buffered.includes(event.i)) return result(state);
      const s = { ...state, buffered: insert(state.buffered, event.i) };
      if (s.phase === "buffering" && event.i === s.current)
        commands.push({ type: "startSentence", i: event.i });
      return result(s);
    }

    case "skip": {
      if (stale(event.job)) return result(state);
      return result(settle({ ...state, skipped: insert(state.skipped, event.i) }, commands));
    }

    case "serverError": {
      if (stale(event.job)) return result(state);
      if (event.i === undefined) {
        commands.push(
          { type: "stopAudio" },
          { type: "clearHighlight" },
          { type: "surface", level: "error", message: event.message },
        );
        return result({ ...state, phase: "error", error: event.message });
      }
      commands.push({
        type: "surface",
        level: "notice",
        message: `Skipped a sentence: ${event.message}`,
      });
      return result(settle({ ...state, skipped: insert(state.skipped, event.i) }, commands));
    }

    case "notice":
      if (stale(event.job)) return result(state);
      commands.push({ type: "surface", level: "notice", message: event.message });
      return result(state);

    case "sentenceStarted": {
      if (!active(state) || event.i !== state.current) return result(state);
      commands.push({ type: "highlight", i: event.i });
      return result({
        ...state,
        midSentence: true,
        phase: state.phase === "paused" ? "paused" : "playing",
      });
    }

    case "sentenceEnded": {
      if (!active(state) || event.i !== state.current) return result(state);
      commands.push(
        { type: "played", job: jobId(state), i: event.i },
        { type: "dropAudio", i: event.i },
      );
      const s = {
        ...state,
        buffered: state.buffered.filter((i) => i !== event.i),
        midSentence: false,
      };
      return result(advance(s, event.i, commands));
    }
  }
}
