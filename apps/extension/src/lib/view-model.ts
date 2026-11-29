import type { Session } from "../background/controller.ts";

export type StatusKind = "idle" | "buffering" | "playing" | "paused" | "error";

export interface PlayerView {
  status: StatusKind;
  /** Where the reading is (0-based sentence), or null when nothing is being read. */
  progress: { current: number; total: number } | null;
  /** Words from the current sentence to the end, for the time-left estimate (0 when not reading). */
  wordsLeft: number;
  can: {
    /** Reading can always be (re)started from the page. */
    read: boolean;
    pause: boolean;
    resume: boolean;
    stop: boolean;
    prev: boolean;
    next: boolean;
  };
  notice: { level: "notice" | "error"; message: string } | null;
}

const countWords = (text: string): number =>
  text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)?.length ?? 0;

/** What the popup and the in-page dock show for a stored session. Pure, so it is unit-tested. */
export function describePlayer(session: Session | null): PlayerView {
  const player = session?.player;
  const status: StatusKind = player?.phase ?? "idle";
  const reading = status === "buffering" || status === "playing" || status === "paused";
  const total = player?.total ?? 0;
  const current = player?.current ?? 0;
  const wordsLeft = reading
    ? (session?.document?.sentences ?? [])
        .filter((s) => s.i >= current)
        .reduce((sum, s) => sum + countWords(s.text), 0)
    : 0;
  return {
    status,
    progress: reading ? { current, total } : null,
    wordsLeft,
    can: {
      read: true,
      pause: status === "buffering" || status === "playing",
      resume: status === "paused",
      stop: reading || status === "error",
      prev: reading && current > 0,
      next: reading && current < total - 1,
    },
    notice: session?.notice ?? null,
  };
}

/** Whether `tabId` is the tab being read (playing, waiting, paused, or stopped by an error). */
export const readsTab = (session: Session | null, tabId: number): boolean =>
  session?.tabId === tabId && (session.player.phase ?? "idle") !== "idle";
