import { describe, expect, test } from "vite-plus/test";
import { windowOf } from "../src/index.ts";

describe("windowOf", () => {
  test("the first window is small, so speech can start quickly: 0-4", () => {
    expect(windowOf(0)).toEqual({ index: 0, start: 0, end: 4 });
    expect(windowOf(4)).toEqual({ index: 0, start: 0, end: 4 });
  });

  test("then windows of 40 with fixed boundaries counted from the document start: 5-44, 45-84", () => {
    expect(windowOf(5)).toEqual({ index: 1, start: 5, end: 44 });
    expect(windowOf(44)).toEqual({ index: 1, start: 5, end: 44 });
    expect(windowOf(45)).toEqual({ index: 2, start: 45, end: 84 });
    expect(windowOf(85)).toEqual({ index: 3, start: 85, end: 124 });
  });

  test("a sentence belongs to the same window however it is reached", () => {
    expect(windowOf(30)).toEqual(windowOf(7));
  });
});
