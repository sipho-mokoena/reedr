// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { segmentSentences } from "@reedr/core";
import { mapFromRange, mapFromRoots, type TextMap } from "../src/content/text-map.ts";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures/pages", name), "utf8");

function load(html: string) {
  document.documentElement.innerHTML = html;
}

/** What the ranges for sentence k actually cover, for comparison with the sentence text. */
const covered = (map: TextMap, start: number, end: number) =>
  map.rangesFor(start, end).map((r) => r.toString());

describe("mapFromRoots", () => {
  beforeEach(() => load("<body></body>"));

  test("joins inline markup into one flowing paragraph and separates blocks with a blank line", () => {
    document.body.innerHTML = "<p>Hello <b>big</b> world.</p><p>Second   paragraph\n here.</p>";
    const map = mapFromRoots([document.body]);
    expect(map.text).toBe("Hello big world.\n\nSecond paragraph here.");
  });

  test("whitespace between blocks (formatting newlines in the HTML) adds no extra separators", () => {
    document.body.innerHTML =
      "<article>\n  <p>One.</p>\n  <p>Two.</p>\n  <ul>\n <li>Three.</li>\n </ul>\n</article>";
    expect(mapFromRoots([document.body]).text).toBe("One.\n\nTwo.\n\nThree.");
  });

  test("a sentence that crosses inline elements maps to one range per text node", () => {
    document.body.innerHTML =
      "<p>Dr. Lind kept the light at <b>Cape Orrin</b> for years. Next.</p>";
    const map = mapFromRoots([document.body]);
    const [first] = segmentSentences(map.text);
    expect(first!.text).toBe("Dr. Lind kept the light at Cape Orrin for years.");
    const parts = covered(map, first!.start, first!.end);
    expect(parts).toEqual(["Dr. Lind kept the light at ", "Cape Orrin", " for years."]);
  });

  test("every sentence's ranges together read exactly the sentence", () => {
    document.body.innerHTML =
      "<h2>Title</h2><p>One <i>two</i> three.   Four\nfive. Six <a href='#'>seven</a>.</p><ul><li>Item a.</li><li>Item b.</li></ul>";
    const map = mapFromRoots([document.body]);
    for (const s of segmentSentences(map.text)) {
      expect(covered(map, s.start, s.end).join("").replace(/\s+/g, " ")).toBe(
        s.text.replace(/\s+/g, " "),
      );
    }
  });

  test("skips scripts, styles and hidden content", () => {
    document.body.innerHTML =
      "<p>Seen.</p><script>var x = 'nope';</script><style>p{}</style><p hidden>Hidden.</p><p style='display:none'>Gone.</p><p aria-hidden='true'>Aria.</p><p>Also seen.</p>";
    expect(mapFromRoots([document.body]).text).toBe("Seen.\n\nAlso seen.");
  });

  test("a code block is spoken as one short line and highlighted as a whole", () => {
    document.body.innerHTML = "<p>Before.</p><pre><code>a();\nb();</code></pre><p>After.</p>";
    const map = mapFromRoots([document.body]);
    expect(map.text).toBe("Before.\n\nThere is a code block here.\n\nAfter.");
    expect(map.blocks).toEqual([{ kind: "code", start: 9, end: 36, raw: "a(); b();" }]);
    const note = segmentSentences(map.text)[1]!;
    expect(covered(map, note.start, note.end).join("")).toBe("a();\nb();");
  });

  test("a table is spoken as one short line too", () => {
    document.body.innerHTML =
      "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><p>After.</p>";
    const map = mapFromRoots([document.body]);
    expect(map.text).toBe("There is a table here.\n\nAfter.");
    expect(map.blocks[0]).toMatchObject({ kind: "table", raw: "A B 1 2" });
    expect(covered(map, 0, 22).join("")).toBe("AB12");
  });

  test("positionAt finds the text position of a point in the DOM, for click-to-jump", () => {
    document.body.innerHTML = "<p>Alpha beta.</p><p>Gamma <b>delta</b>.</p>";
    const map = mapFromRoots([document.body]);
    const b = document.querySelector("b")!.firstChild as Text;
    const pos = map.positionAt(b, 2)!;
    expect(map.text.slice(pos)).toBe("lta.");
    expect(map.positionAt(document.createTextNode("elsewhere"), 0)).toBeNull();
  });
});

describe("mapFromRange (a selection)", () => {
  test("covers only the selected text, clipped at both ends", () => {
    document.body.innerHTML =
      "<p>Before this. <b>Start here</b> and go on. Stop here. After that.</p>";
    const p = document.querySelector("p")!;
    const range = document.createRange();
    range.setStart(document.querySelector("b")!.firstChild!, 0);
    range.setEnd(p.lastChild!, " and go on. Stop here.".length);
    const map = mapFromRange(range);
    expect(map.text).toBe("Start here and go on. Stop here.");
    const sentences = segmentSentences(map.text);
    expect(sentences.map((s) => s.text)).toEqual(["Start here and go on.", "Stop here."]);
    expect(covered(map, sentences[0]!.start, sentences[0]!.end)).toEqual([
      "Start here",
      " and go on.",
    ]);
  });

  test("a selection inside one text node", () => {
    document.body.innerHTML = "<p>The quick brown fox jumps.</p>";
    const text = document.querySelector("p")!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 4);
    range.setEnd(text, 15);
    expect(mapFromRange(range).text).toBe("quick brown");
  });
});

describe("the article fixture", () => {
  test("selecting the whole body gives every visible sentence in order", () => {
    load(fixture("article.html"));
    const map = mapFromRoots([document.body]);
    const sentences = segmentSentences(map.text).map((s) => s.text);
    expect(sentences).toContain("Dr. Mara Lind kept the light at Cape Orrin for 31 years.");
    expect(sentences).toContain("Letters came by boat, e.g. in calm weather.");
    expect(sentences).toContain("There is a code block here.");
    expect(sentences).toContain("There is a table here.");
    expect(sentences.join(" ")).not.toMatch(/tracking|Buy our amazing/);
  });
});
