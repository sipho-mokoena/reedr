import { segmentSentences, type Sentence } from "@reedr/core";
import type { TextMap } from "./text-map.ts";

export const HIGHLIGHT_NAME = "reedr-current";
/** How long auto-scroll stays out of the way after the user last scrolled. */
export const USER_SCROLL_PAUSE_MS = 4000;

export interface ReadingViewDeps {
  /** `CSS.highlights` */
  registry: {
    set(name: string, highlight: Highlight): unknown;
    delete(name: string): unknown;
    has(name: string): boolean;
  };
  createHighlight(ranges: Range[]): Highlight;
  scrollBy(dy: number): void;
  viewportHeight(): number;
  rectOf(range: Range): { top: number; bottom: number };
  now(): number;
}

/** The comfortable band of the viewport: above it or below it, the page should move. */
export function needsScroll(
  rect: { top: number; bottom: number },
  viewportHeight: number,
): boolean {
  return rect.top < viewportHeight * 0.1 || rect.bottom > viewportHeight * 0.75;
}

/**
 * What the page shows while reading: the current sentence highlighted (CSS Custom Highlight API, so the page's
 * DOM is never changed), kept in view by auto-scroll that steps aside while the user scrolls, plus lookup of
 * the sentence under a click. It works on the text map frozen when the user pressed play.
 */
export class ReadingView {
  private readonly sentences: Sentence[];
  private lastUserScroll = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly map: TextMap,
    private readonly deps: ReadingViewDeps,
  ) {
    // The same segmenter on the same text: indices here match the `source` the service worker stored.
    this.sentences = segmentSentences(map.text);
  }

  highlight(source: number): void {
    const sentence = this.sentences[source];
    if (!sentence) return;
    const ranges = this.map.rangesFor(sentence.start, sentence.end);
    if (ranges.length === 0) return;
    this.deps.registry.set(HIGHLIGHT_NAME, this.deps.createHighlight(ranges));
    this.reveal(ranges[0] as Range);
  }

  clear(): void {
    this.deps.registry.delete(HIGHLIGHT_NAME);
  }

  /** Call when the user scrolls (wheel, touch, scroll keys): auto-scroll waits a few seconds. */
  userScrolled(): void {
    this.lastUserScroll = this.deps.now();
  }

  /** The index of the sentence containing a DOM point, or null. */
  sentenceAt(node: Node, offset: number): number | null {
    const position = this.map.positionAt(node, offset);
    if (position === null) return null;
    const index = this.sentences.findIndex((s) => position >= s.start && position <= s.end);
    return index >= 0 ? index : null;
  }

  private reveal(range: Range): void {
    if (this.deps.now() - this.lastUserScroll < USER_SCROLL_PAUSE_MS) return;
    const rect = this.deps.rectOf(range);
    const height = this.deps.viewportHeight();
    if (needsScroll(rect, height)) this.deps.scrollBy(rect.top - height * 0.3);
  }
}

/** The real browser dependencies. */
export function browserDeps(win: Window & typeof globalThis): ReadingViewDeps {
  return {
    registry: (win.CSS as unknown as { highlights: ReadingViewDeps["registry"] }).highlights,
    createHighlight: (ranges) =>
      new (win as unknown as { Highlight: new (...r: Range[]) => Highlight }).Highlight(...ranges),
    scrollBy: (dy) => win.scrollBy({ top: dy, behavior: "smooth" }),
    viewportHeight: () => win.innerHeight,
    rectOf: (range) => range.getBoundingClientRect(),
    now: () => Date.now(),
  };
}
