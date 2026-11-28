import { describe, expect, test } from "vite-plus/test";
import cases from "./golden/clean.json" with { type: "json" };
import { cleanSentence } from "../src/index.ts";

describe("cleanSentence (golden)", () => {
  test.each(cases)("$name", ({ input, spoken }) => {
    expect(cleanSentence(input)).toBe(spoken);
  });

  test("is idempotent: cleaning spoken text changes nothing", () => {
    for (const { spoken } of cases) expect(cleanSentence(spoken)).toBe(spoken);
  });
});
