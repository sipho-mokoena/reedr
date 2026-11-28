/**
 * The windows the optional AI cleanup works in. Boundaries are fixed and counted from the start of the
 * document (0-4, then 5-44, 45-84, ...), so the same sentences always land in the same window, wherever
 * reading starts or a seek lands. The first window is short so speech can begin quickly.
 */
export interface SentenceWindow {
  index: number;
  /** First and last sentence index of the window, inclusive. */
  start: number;
  end: number;
}

const FIRST_END = 4;
const SIZE = 40;

export function windowOf(i: number): SentenceWindow {
  if (i <= FIRST_END) return { index: 0, start: 0, end: FIRST_END };
  const index = 1 + Math.floor((i - (FIRST_END + 1)) / SIZE);
  const start = FIRST_END + 1 + (index - 1) * SIZE;
  return { index, start, end: start + SIZE - 1 };
}
