import type { PlayerView } from "./view-model.ts";

export interface DockControls {
  visible: boolean;
  /** The big round button: pause while playing or waiting, resume when paused, retry after an error. */
  primary: "pause" | "resume" | "retry";
  /** Waiting for audio: the button shows it is busy. */
  busy: boolean;
  /** Previous / next sentence, or null when stepping makes no sense. */
  steps: { prev: boolean; next: boolean } | null;
  /** How far through the reading, 0–1, shown as a ring around the button. */
  progress: number | null;
}

/** Which controls the in-page dock shows for a player view. Idle shows no dock at all. */
export function dockControls(view: PlayerView): DockControls {
  const { status, can, progress } = view;
  if (status === "error")
    return { visible: true, primary: "retry", busy: false, steps: null, progress: null };
  return {
    visible: status !== "idle",
    primary: can.resume ? "resume" : "pause",
    busy: status === "buffering",
    steps: { prev: can.prev, next: can.next },
    progress: progress && progress.total > 0 ? progress.current / progress.total : null,
  };
}

/** Below this window height the dock starts collapsed to its play button. */
const COMPACT_HEIGHT = 440;
export const startsCollapsed = (viewportHeight: number): boolean => viewportHeight < COMPACT_HEIGHT;

const EDGE = 8;
const GAP = 12;

/** Where a dock sheet goes: left of the dock, centred on the button that opened it, inside the window. */
export function sheetPlacement(input: {
  anchorY: number;
  dockLeft: number;
  sheet: { width: number; height: number };
  viewport: { width: number; height: number };
}): { left: number; top: number; maxHeight: number } {
  const { anchorY, dockLeft, sheet, viewport } = input;
  const maxHeight = viewport.height - 2 * EDGE;
  const height = Math.min(sheet.height, maxHeight);
  const top = Math.min(Math.max(anchorY - height / 2, EDGE), viewport.height - height - EDGE);
  const left = Math.max(EDGE, dockLeft - GAP - sheet.width);
  return { left, top, maxHeight };
}
