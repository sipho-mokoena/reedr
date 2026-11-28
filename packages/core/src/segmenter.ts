/**
 * A rule-based sentence segmenter. Deliberately not `Intl.Segmenter`: its answers change with each
 * browser's ICU version, and the sentence list is part of what must be identical every time.
 *
 * Offsets index the input string, so a caller that built the input from DOM text nodes can map every
 * sentence back to a DOM range.
 */

export interface Sentence {
  index: number;
  /** The sentence, trimmed. Equal to `input.slice(start, end)`. */
  text: string;
  start: number;
  end: number;
}

/** Abbreviations that never end a sentence ("Dr. Smith", "e.g. a hammer"). */
const NEVER_END = new Set([
  "mr",
  "mrs",
  "ms",
  "mx",
  "dr",
  "prof",
  "sr",
  "jr",
  "st",
  "mt",
  "ft",
  "gen",
  "col",
  "sgt",
  "capt",
  "cpt",
  "lt",
  "cmdr",
  "adm",
  "maj",
  "rev",
  "hon",
  "gov",
  "sen",
  "rep",
  "pres",
  "supt",
  "det",
  "insp",
  "messrs",
  "mme",
  "mlle",
  "vs",
  "cf",
  "viz",
  "e.g",
  "i.e",
  "fig",
  "figs",
  "eq",
  "eqs",
  "vol",
  "vols",
  "ch",
  "sec",
  "approx",
  "dept",
  "est",
  "ca",
  "ex",
]);

/** Abbreviations that end a sentence only when a capitalised word follows ("in the U.S. He works"). */
const MAYBE_END = new Set([
  "etc",
  "al",
  "a.m",
  "p.m",
  "u.s",
  "u.k",
  "u.n",
  "u.s.a",
  "ph.d",
  "m.d",
  "b.a",
  "m.a",
  "d.c",
  "inc",
  "ltd",
  "co",
  "corp",
]);

/** Months: "Jan. 5" continues, "Jan. The" may end. */
const MONTHS = new Set([
  "jan",
  "feb",
  "mar",
  "apr",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
]);

const TERMINATORS = new Set([".", "!", "?", "…"]);
const CLOSERS = new Set(['"', "'", "”", "’", ")", "]", "}", "»", "›"]);
const OPENING_TOKEN_PREFIX = /^[("'“‘[{«]+/;

const isSpace = (ch: string) =>
  ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === " " || ch === "\f";
const isDigit = (ch: string) => ch >= "0" && ch <= "9";
const isUpper = (ch: string) => ch !== ch.toLowerCase() && ch === ch.toUpperCase();
const isLower = (ch: string) => ch !== ch.toUpperCase() && ch === ch.toLowerCase();

/** The word that ends just before `end`, without leading quotes or brackets. */
function tokenBefore(text: string, end: number, floor: number): string {
  let begin = end;
  while (begin > floor && !isSpace(text[begin - 1] as string)) begin--;
  return text.slice(begin, end).replace(OPENING_TOKEN_PREFIX, "");
}

function startsLine(text: string, tokenEnd: number, token: string, floor: number): boolean {
  let begin = tokenEnd - token.length;
  while (begin > floor && (text[begin - 1] === " " || text[begin - 1] === "\t")) begin--;
  return begin === floor || text[begin - 1] === "\n";
}

/** Does a "." directly after `token` end a sentence, given the next character `next`? */
function periodEnds(token: string, next: string, atLineStart: boolean): boolean {
  const lower = token.toLowerCase();
  const nextLower = isLower(next);
  if (nextLower) return false;
  if (token.length === 1 && isUpper(token) && token !== "I") return false; // an initial: "J. K. Rowling"
  if (/^\d+$/.test(token) && atLineStart) return false; // a list number: "1. Introduction"
  if (NEVER_END.has(lower)) return false;
  if (lower === "no" && isDigit(next)) return false;
  if (MONTHS.has(lower) && isDigit(next)) return false;
  if (MAYBE_END.has(lower)) return isUpper(next);
  return true;
}

function segmentParagraph(text: string, from: number, to: number, out: Sentence[]): void {
  let sentenceStart = from;
  const emit = (end: number) => {
    let start = sentenceStart;
    let finish = end;
    while (start < finish && isSpace(text[start] as string)) start++;
    while (finish > start && isSpace(text[finish - 1] as string)) finish--;
    if (finish > start)
      out.push({ index: out.length, text: text.slice(start, finish), start, end: finish });
  };

  let i = from;
  while (i < to) {
    const ch = text[i] as string;
    if (!TERMINATORS.has(ch)) {
      i++;
      continue;
    }
    let runEnd = i;
    while (runEnd < to && TERMINATORS.has(text[runEnd] as string)) runEnd++;
    let after = runEnd;
    while (after < to && CLOSERS.has(text[after] as string)) after++;

    // A terminator only ends a sentence when whitespace follows (so "3.14" and "a.b@c.org" never do).
    if (after < to && !isSpace(text[after] as string)) {
      i = after;
      continue;
    }
    let next = after;
    while (next < to && isSpace(text[next] as string)) next++;
    if (next >= to) break; // the paragraph ends here anyway

    const nextChar = text[next] as string;
    const single = runEnd - i === 1 && ch === ".";
    let ends: boolean;
    if (single && after === runEnd) {
      const token = tokenBefore(text, i, from);
      ends = periodEnds(token, nextChar, startsLine(text, i, token, from));
    } else if (single) {
      // A period inside closing quotes or brackets ends the sentence unless a lowercase word follows.
      ends = !isLower(nextChar);
    } else {
      ends = !isLower(nextChar);
    }
    if (ends) {
      emit(after);
      sentenceStart = next;
    }
    i = after;
  }
  emit(to);
}

export function segmentSentences(text: string): Sentence[] {
  const sentences: Sentence[] = [];
  const blank = /\n[ \t\r\f ]*\n/g;
  let from = 0;
  for (let match = blank.exec(text); match; match = blank.exec(text)) {
    segmentParagraph(text, from, match.index, sentences);
    from = match.index + match[0].length;
    blank.lastIndex = from;
  }
  segmentParagraph(text, from, text.length, sentences);
  return sentences;
}

/**
 * Splits a long sentence into parts of at most `max` characters for synthesis, preferring to cut after a
 * comma, then after other clause punctuation, then at a space. Parts share their sentence's index.
 */
export function splitIntoParts(sentence: string, max: number): string[] {
  const parts: string[] = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    const comma = window.lastIndexOf(", ");
    const clause = Math.max(
      window.lastIndexOf("; "),
      window.lastIndexOf(": "),
      window.lastIndexOf(" – "),
    );
    const space = window.lastIndexOf(" ");
    // Cut after the punctuation (inclusive), or at the space; never leave a tiny stub.
    const floor = Math.floor(max / 4);
    let cut: number;
    if (comma > floor) cut = comma + 1;
    else if (clause > floor) cut = clause + 1;
    else if (space > floor) cut = space;
    else cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
