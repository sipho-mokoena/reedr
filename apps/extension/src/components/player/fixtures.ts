import type { PlayerView } from "@/lib/view-model";

const reading = { read: true, pause: true, resume: false, stop: true, prev: true, next: true };

/** Views for each state, shared by the stories. */
export const views = {
  idle: {
    status: "idle",
    progress: null,
    wordsLeft: 0,
    can: { read: true, pause: false, resume: false, stop: false, prev: false, next: false },
    notice: null,
  },
  buffering: {
    status: "buffering",
    progress: { current: 3, total: 12 },
    wordsLeft: 1480,
    can: reading,
    notice: null,
  },
  playing: {
    status: "playing",
    progress: { current: 3, total: 12 },
    wordsLeft: 1480,
    can: reading,
    notice: null,
  },
  paused: {
    status: "paused",
    progress: { current: 7, total: 12 },
    wordsLeft: 620,
    can: { ...reading, pause: false, resume: true },
    notice: null,
  },
  error: {
    status: "error",
    progress: null,
    wordsLeft: 0,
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
