import { describe, expect, test } from "vite-plus/test";
import { segmentSentences, splitIntoParts } from "../src/index.ts";

const texts = (input: string) => segmentSentences(input).map((s) => s.text);

describe("segmentSentences: basics", () => {
  test("splits at . ! ? followed by a capital", () => {
    expect(texts("It works. Does it? Yes! Good.")).toEqual([
      "It works.",
      "Does it?",
      "Yes!",
      "Good.",
    ]);
  });

  test("a single sentence stays whole, with or without a terminator", () => {
    expect(texts("Just one sentence.")).toEqual(["Just one sentence."]);
    expect(texts("No terminator here")).toEqual(["No terminator here"]);
  });

  test("empty and whitespace-only input has no sentences", () => {
    expect(texts("")).toEqual([]);
    expect(texts(" \n\t ")).toEqual([]);
  });

  test("does not split before a lowercase word", () => {
    expect(texts("He paid $5 for a pen. he said that was fine.")).toEqual([
      "He paid $5 for a pen. he said that was fine.",
    ]);
  });

  test("a blank line always ends a sentence, a single newline does not", () => {
    expect(texts("A heading\n\nThe body starts here and\ncontinues.")).toEqual([
      "A heading",
      "The body starts here and\ncontinues.",
    ]);
  });

  test("indexes are 0-based and consecutive", () => {
    expect(segmentSentences("One. Two. Three.").map((s) => s.index)).toEqual([0, 1, 2]);
  });
});

describe("segmentSentences: offsets", () => {
  test("start and end index the original string exactly", () => {
    const input = "  First one.   Second one!\n\n  Third.  ";
    for (const sentence of segmentSentences(input)) {
      expect(input.slice(sentence.start, sentence.end)).toBe(sentence.text);
    }
    expect(segmentSentences(input).map((s) => [s.start, s.end])).toEqual([
      [2, 12],
      [15, 26],
      [30, 36],
    ]);
  });
});

describe("segmentSentences: abbreviations, initials, numbers", () => {
  test.each([
    ["titles", "Dr. Smith met Mr. Jones and Mrs. Lee at St. Mary's. They talked.", 2],
    ["e.g. and i.e.", "Use a tool, e.g. a hammer, or i.e. anything heavy. Then stop.", 2],
    ["initials", "I met J. K. Rowling yesterday. She was kind.", 2],
    ["U.S. before a lowercase word", "The U.S. government agreed. It was done.", 2],
    ["U.S. before a capital", "He lives in the U.S. He works in Ohio.", 2],
    ["et al.", "See Smith et al. for details. It is long.", 2],
    ["vs.", "Cats vs. dogs is an old debate. Nobody wins.", 2],
    ["a.m. and p.m.", "We met at 9 a.m. and left at 5 p.m. It was a long day.", 2],
    ["Ph.D.", "She has a Ph.D. in physics. It took years.", 2],
    [
      "month abbreviations before a number",
      "It happened on Jan. 5 in a cold year. Nobody forgot.",
      2,
    ],
    ["No. before a number", "He was No. 1 that year. Then he retired.", 2],
    ["etc. at the end of a sentence", "We bought pens, paper, etc. Then we left.", 2],
  ])("%s", (_name, input, count) => {
    expect(segmentSentences(input)).toHaveLength(count);
  });

  test("decimals, versions, money and times are not boundaries", () => {
    expect(
      texts("Pi is 3.14159 and costs $1,000.50 in version 2.0.1 at 10.30 sharp. Next."),
    ).toEqual(["Pi is 3.14159 and costs $1,000.50 in version 2.0.1 at 10.30 sharp.", "Next."]);
  });

  test("list numbers at the start of a line are not sentences", () => {
    expect(texts("1. Introduction\n\n2. Methods are described below.")).toEqual([
      "1. Introduction",
      "2. Methods are described below.",
    ]);
  });
});

describe("segmentSentences: ellipses, quotes, brackets, urls", () => {
  test("an ellipsis before a lowercase word continues the sentence; before a capital it ends it", () => {
    expect(texts("Wait... what happened? Hmm... Fine.")).toEqual([
      "Wait... what happened?",
      "Hmm...",
      "Fine.",
    ]);
    expect(texts("And then… nothing. Silence…")).toEqual(["And then… nothing.", "Silence…"]);
  });

  test("a terminator inside closing quotes ends the sentence after the quote", () => {
    expect(texts('She said, "Stop." Then she left.')).toEqual([
      'She said, "Stop."',
      "Then she left.",
    ]);
    expect(texts("He asked, “Why?” Nobody answered.")).toEqual([
      "He asked, “Why?”",
      "Nobody answered.",
    ]);
  });

  test("a quoted sentence followed by a lowercase attribution is one sentence", () => {
    expect(texts('"Stop," he said. "Now." She froze.')).toEqual([
      '"Stop," he said.',
      '"Now."',
      "She froze.",
    ]);
    expect(texts('"Leave now." he whispered. Then silence.')).toEqual([
      '"Leave now." he whispered.',
      "Then silence.",
    ]);
  });

  test("a sentence ending inside brackets", () => {
    expect(texts("It was fine (see above.) Then it broke.")).toEqual([
      "It was fine (see above.)",
      "Then it broke.",
    ]);
  });

  test("urls and e-mail addresses keep their dots, and a final dot still ends the sentence", () => {
    expect(texts("Visit https://example.com/a.html. Or mail me at a.b@c.org. Thanks.")).toEqual([
      "Visit https://example.com/a.html.",
      "Or mail me at a.b@c.org.",
      "Thanks.",
    ]);
  });

  test("repeated terminators stay together", () => {
    expect(texts("What?! Really?? Yes!!! OK.")).toEqual(["What?!", "Really??", "Yes!!!", "OK."]);
  });
});

describe("segmentSentences: determinism", () => {
  test("the same input always gives the same output", () => {
    const input = 'Dr. Who? "Yes." The U.S. e.g. 3.5 apples… Fine.';
    expect(segmentSentences(input)).toEqual(segmentSentences(input));
  });

  test("does not depend on Intl.Segmenter", () => {
    const original = Object.getOwnPropertyDescriptor(Intl, "Segmenter");
    Object.defineProperty(Intl, "Segmenter", { value: undefined, configurable: true });
    try {
      expect(texts("One. Two.")).toEqual(["One.", "Two."]);
    } finally {
      if (original) Object.defineProperty(Intl, "Segmenter", original);
    }
  });
});

describe("splitIntoParts", () => {
  test("a short sentence is a single part", () => {
    expect(splitIntoParts("Short one, with a comma.", 300)).toEqual(["Short one, with a comma."]);
  });

  test("a long sentence is split after commas into parts of at most `max` characters", () => {
    const clause = "this is a fairly long clause of text";
    const sentence = `${Array.from({ length: 12 }, () => clause).join(", ")}.`;
    const parts = splitIntoParts(sentence, 100);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join(" ")).toBe(sentence);
    expect(parts.slice(0, -1).every((p) => p.endsWith(","))).toBe(true);
  });

  test("falls back to spaces when there is no comma", () => {
    const sentence = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const parts = splitIntoParts(sentence, 80);
    expect(parts.every((p) => p.length <= 80)).toBe(true);
    expect(parts.join(" ")).toBe(sentence);
  });
});
