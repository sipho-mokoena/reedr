import type { ClientMessage, PlayerEvent } from "@reedr/core";

/** Service worker -> offscreen document. */
export type OffscreenCommand =
  | { type: "connect"; url: string; token: string }
  | { type: "send"; message: ClientMessage }
  | { type: "startSentence"; i: number }
  | { type: "pauseAudio" }
  | { type: "resumeAudio" }
  | { type: "stopAudio" }
  | { type: "dropAudio"; i: number }
  | { type: "setSpeed"; rate: number }
  | { type: "disconnect" };

/** Offscreen document -> service worker. */
export type OffscreenReport =
  | { type: "ready" }
  /** The document is going away (best effort: Chrome does not always deliver this). */
  | { type: "closed" }
  | { type: "event"; event: PlayerEvent };

/** Service worker -> content script. */
export type ContentMessage =
  | { type: "highlight"; source: number }
  | { type: "clearHighlight" }
  | { type: "notice"; level: "notice" | "error"; message: string };

/** Popup / floating player / content script -> service worker. */
export type UiAction =
  | { type: "read"; text: string; tabId: number | null }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "jump"; i: number }
  | { type: "setSpeed"; rate: number };

/** Every runtime message carries a `target` so each context ignores what is not for it. */
export type Envelope =
  | { target: "offscreen"; command: OffscreenCommand }
  | { target: "background"; report: OffscreenReport }
  | { target: "background"; action: UiAction }
  | { target: "content"; message: ContentMessage };
