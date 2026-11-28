import { describe, expect, test } from "vite-plus/test";
import { buildDocument, wireSentences } from "../src/background/document.ts";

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
