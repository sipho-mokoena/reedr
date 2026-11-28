// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { segmentSentences } from "@reedr/core";
import { extract, extractPage } from "../src/content/extract.ts";
import golden from "./golden/article.json" with { type: "json" };

const loadFixture = (name: string) => {
  document.documentElement.innerHTML = readFileSync(
    join(import.meta.dirname, "fixtures/pages", name),
    "utf8",
  );
};

describe("extractPage (golden: saved page -> sentences and ranges)", () => {
  beforeEach(() => loadFixture("article.html"));

  test("reads the article and leaves out navigation, ads, related stories and the footer", () => {
    const extraction = extractPage(document)!;
    const sentences = segmentSentences(extraction.map.text).map((s) => s.text);
    expect(sentences).toEqual(golden.sentences);
  });

  test("every sentence's ranges read back that sentence in the live DOM (a code or table line highlights its whole block)", () => {
    const { map } = extractPage(document)!;
    const normal = (text: string) => text.replace(/\s+/g, " ").trim();
    for (const s of segmentSentences(map.text)) {
      const read = normal(
        map
          .rangesFor(s.start, s.end)
          .map((r) => r.toString())
          .join(""),
      );
      if (s.text.startsWith("There is a ")) {
        expect(read).not.toBe("");
        expect(read).not.toBe(s.text);
      } else {
        expect(read).toBe(normal(s.text));
      }
    }
    const code = segmentSentences(map.text).find((s) => s.text === "There is a code block here.")!;
    expect(
      map
        .rangesFor(code.start, code.end)
        .map((r) => r.toString())
        .join(""),
    ).toBe("lamp.on();\nlamp.rotate(30);");
  });

  test("the page is left exactly as it was found", () => {
    const before = document.documentElement.outerHTML;
    extractPage(document);
    expect(document.documentElement.outerHTML).toBe(before);
  });

  test("the same page always gives the same text", () => {
    const first = extractPage(document)!.map.text;
    loadFixture("article.html");
    expect(extractPage(document)!.map.text).toBe(first);
  });
});

describe("extract", () => {
  beforeEach(() => loadFixture("article.html"));

  test("auto prefers the selection", () => {
    const p = document.querySelector("article p")!;
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(extract(document, "auto")!.kind).toBe("selection");
    selection.removeAllRanges();
  });

  test("auto falls back to the page when nothing is selected", () => {
    window.getSelection()!.removeAllRanges();
    expect(extract(document, "auto")!.kind).toBe("page");
  });

  test("selection mode with no selection gives nothing", () => {
    window.getSelection()!.removeAllRanges();
    expect(extract(document, "selection")).toBeNull();
  });
});
