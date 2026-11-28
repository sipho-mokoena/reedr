import type { PlayerView } from "@/lib/view-model";

/** Views for each state, shared by the stories. */
export const views = {
  idle: {
    status: "idle",
    label: "Ready",
    position: null,
    can: { read: true, pause: false, resume: false, stop: false, prev: false, next: false },
    notice: null,
  },
  buffering: {
    status: "buffering",
    label: "Buffering…",
    position: "Sentence 4 of 12",
    can: { read: true, pause: true, resume: false, stop: true, prev: true, next: true },
    notice: null,
  },
  playing: {
    status: "playing",
    label: "Playing",
    position: "Sentence 4 of 12",
    can: { read: true, pause: true, resume: false, stop: true, prev: true, next: true },
    notice: null,
  },
  paused: {
    status: "paused",
    label: "Paused",
    position: "Sentence 4 of 12",
    can: { read: true, pause: false, resume: true, stop: true, prev: true, next: true },
    notice: null,
  },
  error: {
    status: "error",
    label: "Problem",
    position: null,
    can: { read: true, pause: false, resume: false, stop: true, prev: false, next: false },
    notice: {
      level: "error",
      message: "The server rejected the token. Check it in the reedr options.",
    },
  },
} satisfies Record<string, PlayerView>;

export const voices = [
  "Diana",
  "Serena",
  "Grace",
  "Martha",
  "Eleanor",
  "Iris",
  "Edith",
  "Otis",
  "Vincent",
  "Max",
  "Danny",
];
