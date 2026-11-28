import { describe, expect, test } from "vite-plus/test";
import { buildDocument, wireBlocks, wireSentences } from "../src/background/document.ts";

describe("buildDocument", () => {
  test("segments, cleans and renumbers", () => {
    const doc = buildDocument("Visit https://example.com now. Great work 🎉. 🎉🎉. Last one.");
    expect(doc.sentences.map((s) => [s.i, s.text])).toEqual([
      [0, "Visit a link now."],
      [1, "Great work."],
      [2, "Last one."],
    ]);
  });

  test("remembers which segmenter sentence each one came from, so highlighting can find it", () => {
    const doc = buildDocument("One. 🎉🎉. Three.");
    expect(doc.sentences.map((s) => s.source)).toEqual([0, 2]);
  });

  test("is a frozen snapshot: the text and a hash identify it", () => {
    const a = buildDocument("Same text. Twice.");
    const b = buildDocument("Same text. Twice.");
    expect(a.id).toBe(b.id);
    expect(buildDocument("Different text.").id).not.toBe(a.id);
  });

  test("empty or silent input gives no sentences", () => {
    expect(buildDocument("").sentences).toEqual([]);
    expect(buildDocument("🎉 🎉").sentences).toEqual([]);
  });
});

describe("wireSentences with AI cleanup", () => {
  const doc = buildDocument(
    Array.from({ length: 12 }, (_, i) => `Sentence number ${i}.`).join(" "),
  );

  test("includes the earlier sentences of the starting window, as context, so the window is the same after a reconnect", () => {
    expect(wireSentences(doc, 7, { context: true }).map((s) => s.i)).toEqual([
      5, 6, 7, 8, 9, 10, 11,
    ]);
    expect(wireSentences(doc, 3, { context: true }).map((s) => s.i)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
  });

  test("without AI cleanup only the sentences still to be spoken are sent", () => {
    expect(wireSentences(doc, 7).map((s) => s.i)).toEqual([7, 8, 9, 10, 11]);
  });
});

describe("wireSentences", () => {
  const doc = buildDocument("First one. Second one. Third one.");

  test("sends sentences from the given index on, in the protocol's shape", () => {
    expect(wireSentences(doc, 1)).toEqual([
      { i: 1, text: "Second one." },
      { i: 2, text: "Third one." },
    ]);
  });

  test("splits a long sentence into parts that share an index", () => {
    const long = `${Array.from({ length: 30 }, () => "a rather long clause").join(", ")}.`;
    const wired = wireSentences(buildDocument(long), 0);
    expect(wired.length).toBeGreaterThan(1);
    expect(new Set(wired.map((s) => s.i))).toEqual(new Set([0]));
    expect(wired.every((s) => s.text.length <= 300)).toBe(true);
  });
});

describe("buildDocument with blocks", () => {
  test("sentences inside a code or table block are recorded as that block", () => {
    const text = "Before it.\n\nThere is a code block here.\n\nAfter it.";
    const doc = buildDocument(text, [{ kind: "code", start: 12, end: 39, raw: "a();" }]);
    expect(doc.blocks).toEqual([{ kind: "code", sentences: [1], raw: "a();" }]);
  });

  test("no blocks, no entries", () => {
    expect(buildDocument("Just text.").blocks).toEqual([]);
  });
});

describe("wireBlocks", () => {
  test("gives the protocol shape, carrying the block's raw content for the AI to describe", () => {
    const text = "Before it.\n\nThere is a table here.\n\nAfter it.";
    const doc = buildDocument(text, [
      { kind: "table", start: 12, end: 34, raw: "Year Ships 1990 412" },
    ]);
    expect(wireBlocks(doc, 0)).toEqual([
      { kind: "table", sentences: [{ i: 1, text: "Year Ships 1990 412" }] },
    ]);
    expect(wireBlocks(doc, 2)).toEqual([]);
  });
});
