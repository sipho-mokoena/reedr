/**
 * The offscreen document (reason AUDIO_PLAYBACK) owns the WebSocket and the audio elements, because a
 * service worker can do neither for long. It can only use chrome.runtime, so it takes everything it needs
 * from the service worker's messages and reports what happened back to it.
 */
import type { PlayerEvent } from "@reedr/core";
import type { Envelope, OffscreenCommand, OffscreenReport } from "../lib/messages.ts";
import { AudioQueue } from "./audio-queue.ts";
import { Backoff, ServerConnection, type SocketLike } from "./connection.ts";

const report = (message: OffscreenReport): void => {
  void chrome.runtime
    .sendMessage({ target: "background", report: message } satisfies Envelope)
    .catch(() => undefined);
};
const event = (e: PlayerEvent): void => report({ type: "event", event: e });

/** The job whose audio we accept. Audio from an older job (before a seek or reconnect) is dropped. */
let currentJob = "";
let target: { url: string; token: string } | null = null;
const backoff = new Backoff();
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

const queue = new AudioQueue({
  createAudio: () => new Audio(),
  urls: {
    create: (wav) => URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" })),
    revoke: (url) => URL.revokeObjectURL(url),
  },
  onStarted: (i) => event({ type: "sentenceStarted", i }),
  onEnded: (i) => event({ type: "sentenceEnded", i }),
  onError: (i) => console.warn(`reedr: audio for sentence ${i} could not be played`),
});

const connection = new ServerConnection((url) => new WebSocket(url) as unknown as SocketLike, {
  onConnected: ({ engine, voices, devices, llm, exact }) => {
    backoff.reset();
    report({ type: "server", info: { engine, voices, devices, llm, ...(exact ? { exact } : {}) } });
    event({ type: "connected" });
  },
  onDisconnected: (code) => event({ type: "disconnected", code }),
  onAudio: (header, wav) => {
    if (header.job !== currentJob) return;
    queue.addPart(header.i, header.part, header.last, wav);
    event({ type: "audio", job: header.job, i: header.i, part: header.part, last: header.last });
  },
  onMessage: (message) => {
    if (!("job" in message) || message.job !== currentJob) return;
    if (message.type === "skip") event({ type: "skip", job: message.job, i: message.i });
    else if (message.type === "notice")
      event({ type: "notice", job: message.job, message: message.message });
    else if (message.type === "error")
      event({ type: "serverError", job: message.job, i: message.i, message: message.message });
  },
});

function connect(url: string, token: string): void {
  target = { url, token };
  if (connection.isOpen) {
    event({ type: "connected" }); // already up: tell the controller so it can carry on
    return;
  }
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (target) connection.connect(target.url, target.token);
  }, backoff.next());
}

function handle(command: OffscreenCommand): void {
  switch (command.type) {
    case "connect":
      return connect(command.url, command.token);
    case "send":
      if (command.message.type === "speak") currentJob = command.message.job;
      connection.send(command.message);
      return;
    case "startSentence":
      return queue.start(command.i);
    case "pauseAudio":
      return queue.pause();
    case "resumeAudio":
      return queue.resume();
    case "stopAudio":
      return queue.stop();
    case "dropAudio":
      return queue.drop(command.i);
    case "setSpeed":
      return queue.setRate(command.rate);
    case "disconnect":
      target = null;
      return connection.close();
  }
}

chrome.runtime.onMessage.addListener((message: Envelope) => {
  if (message.target === "offscreen") handle(message.command);
});

// Best effort: Chrome does not always run this before it closes the document, so the service worker
// also checks for the document before it acts.
addEventListener("pagehide", () => report({ type: "closed" }));

report({ type: "ready" });
