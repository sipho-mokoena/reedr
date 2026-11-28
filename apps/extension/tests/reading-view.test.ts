// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { ReadingView, needsScroll, type ReadingViewDeps } from "../src/content/reading-view.ts";
import { mapFromRoots } from "../src/content/text-map.ts";

class FakeHighlight {
  constructor(readonly ranges: Range[]) {}
}

function setup(rect = { top: 300, bottom: 340 }) {
  document.body.innerHTML =
    "<p>First sentence here. Second sentence <b>with bold</b> text.</p><p>Third one.</p>";
  const map = mapFromRoots([document.body]);
  const registry = new Map<string, FakeHighlight>();
  const scrolls: number[] = [];
  let time = 0;
  const deps: ReadingViewDeps = {
    registry: registry as unknown as ReadingViewDeps["registry"],
    createHighlight: (ranges) => new FakeHighlight(ranges) as unknown as Highlight,
    scrollBy: (dy) => scrolls.push(dy),
    viewportHeight: () => 800,
    rectOf: () => rect as DOMRect,
    now: () => time,
  };
  return {
    view: new ReadingView(map, deps),
    registry,
    scrolls,
    advance: (ms: number) => (time += ms),
  };
}

const shown = (registry: Map<string, FakeHighlight>) =>
  (registry.get("reedr-current")?.ranges ?? []).map((r) => r.toString()).join("|");

describe("ReadingView highlighting", () => {
  beforeEach(() => (document.body.innerHTML = ""));

  test("highlights the ranges of the sentence being spoken", () => {
    const { view, registry } = setup();
    view.highlight(1);
    expect(shown(registry)).toBe("Second sentence |with bold| text.");
  });

  test("moving to another sentence replaces the highlight", () => {
    const { view, registry } = setup();
    view.highlight(0);
    view.highlight(2);
    expect(shown(registry)).toBe("Third one.");
  });

  test("clear removes it", () => {
    const { view, registry } = setup();
    view.highlight(0);
    view.clear();
    expect(registry.has("reedr-current")).toBe(false);
  });

  test("an unknown sentence is ignored", () => {
    const { view, registry } = setup();
    view.highlight(99);
    expect(registry.has("reedr-current")).toBe(false);
  });
});

describe("ReadingView click-to-jump", () => {
  test("finds the sentence under a point in the DOM", () => {
    const { view } = setup();
    const bold = document.querySelector("b")!.firstChild!;
    expect(view.sentenceAt(bold, 3)).toBe(1);
    const third = document.querySelectorAll("p")[1]!.firstChild!;
    expect(view.sentenceAt(third, 0)).toBe(2);
  });

  test("a point outside the frozen text is not a sentence", () => {
    const { view } = setup();
    expect(view.sentenceAt(document.createTextNode("elsewhere"), 0)).toBeNull();
  });
});

describe("ReadingView auto-scroll", () => {
  test("scrolls the new sentence into the comfortable part of the viewport when it is off to the side", () => {
    const { view, scrolls } = setup({ top: 760, bottom: 800 });
    view.highlight(0);
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0]).toBeGreaterThan(0);
  });

  test("leaves a sentence alone when it is already comfortably in view", () => {
    const { view, scrolls } = setup({ top: 300, bottom: 340 });
    view.highlight(0);
    expect(scrolls).toEqual([]);
  });

  test("pauses while the user is scrolling, and resumes a few seconds after they stop", () => {
    const { view, scrolls, advance } = setup({ top: 760, bottom: 800 });
    view.userScrolled();
    view.highlight(0);
    expect(scrolls).toEqual([]);
    advance(1000);
    view.highlight(1);
    expect(scrolls).toEqual([]);
    advance(5000);
    view.highlight(2);
    expect(scrolls).toHaveLength(1);
  });
});

describe("needsScroll", () => {
  test.each([
    [{ top: 300, bottom: 340 }, false],
    [{ top: 100, bottom: 140 }, false],
    [{ top: -50, bottom: -10 }, true],
    [{ top: 20, bottom: 60 }, true],
    [{ top: 700, bottom: 760 }, true],
    [{ top: 900, bottom: 940 }, true],
  ])("%o -> %s (viewport 800)", (rect, expected) => {
    expect(needsScroll(rect, 800)).toBe(expected);
  });
});
