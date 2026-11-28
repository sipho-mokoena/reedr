import type { Session } from "../background/controller.ts";

export type StatusKind = "idle" | "buffering" | "playing" | "paused" | "error";

export interface PlayerView {
  status: StatusKind;
  label: string;
  /** "Sentence 4 of 12", or null when nothing is being read. */
  position: string | null;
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

const LABELS: Record<StatusKind, string> = {
  idle: "Ready",
  buffering: "Buffering…",
  playing: "Playing",
  paused: "Paused",
  error: "Problem",
};

/** What the popup and the floating player show for a stored session. Pure, so it is unit-tested. */
export function describePlayer(session: Session | null): PlayerView {
  const player = session?.player;
  const status: StatusKind = player?.phase ?? "idle";
  const reading = status === "buffering" || status === "playing" || status === "paused";
  const total = player?.total ?? 0;
  const current = player?.current ?? 0;
  return {
    status,
    label: LABELS[status],
    position: reading ? `Sentence ${current + 1} of ${total}` : null,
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
