import type { ClientMessage, PlayerEvent } from "@reedr/core";
import type { ServerInfo } from "./server-info.ts";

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
  /** What the server said it offers when the connection was established. */
  | { type: "server"; info: ServerInfo }
  | { type: "event"; event: PlayerEvent };

/** Service worker -> content script. */
export interface Extracted {
  kind: "selection" | "page";
  text: string;
  /** Code and table blocks, as offsets of their spoken placeholder line in `text`. */
  blocks: { kind: "code" | "table"; start: number; end: number; raw: string }[];
}

export type ContentMessage =
  /** Ask the content script for the selection (or the readable page) and freeze it for highlighting. */
  | { type: "extract"; mode: "auto" | "selection" | "page" }
  | { type: "highlight"; source: number }
  | { type: "clearHighlight" }
  | { type: "notice"; level: "notice" | "error"; message: string };

/** Popup / floating player / content script -> service worker. */
export type UiAction =
  | { type: "read"; text: string; tabId: number | null; blocks?: Extracted["blocks"] }
  /** Read what is in a tab: its selection, else the page (what the context menu and shortcut do). */
  | { type: "readTab"; tabId: number; mode: "auto" | "selection" | "page" }
  /** A setting that changes the audio (voice, device, AI cleanup) was saved: carry on from here with it. */
  | { type: "settingsChanged" }
  /** Click-to-jump: the segmenter index (in the extracted text) of the sentence that was clicked. */
  | { type: "jumpSource"; source: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "jump"; i: number }
  | { type: "setSpeed"; rate: number };

/** Every runtime message carries a `target` so each context ignores what is not for it. */
/** Questions a context can ask the service worker (the answer comes back as the message response). */
export type Query = { type: "tab" };

export type Envelope =
  | { target: "background"; query: Query }
  | { target: "offscreen"; command: OffscreenCommand }
  | { target: "background"; report: OffscreenReport }
  | { target: "background"; action: UiAction }
  | { target: "content"; message: ContentMessage };
