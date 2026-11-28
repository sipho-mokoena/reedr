import { describe, expect, test } from "vite-plus/test";
import { widgetPosition } from "../src/content/widget-position.ts";

const viewport = { width: 1000, height: 700 };
const size = { width: 90, height: 32 };

describe("widgetPosition", () => {
  test("goes just below the end of the selection", () => {
    expect(
      widgetPosition({ left: 300, right: 420, top: 200, bottom: 220 }, viewport, size),
    ).toEqual({ x: 420 - 90, y: 228 });
  });

  test("flips above the selection when there is no room below", () => {
    expect(
      widgetPosition({ left: 300, right: 420, top: 660, bottom: 680 }, viewport, size),
    ).toEqual({ x: 330, y: 660 - 32 - 8 });
  });

  test("stays inside the viewport on the right and the left", () => {
    expect(
      widgetPosition({ left: 950, right: 1000, top: 100, bottom: 120 }, viewport, size).x,
    ).toBe(1000 - 90 - 8);
    expect(widgetPosition({ left: 0, right: 20, top: 100, bottom: 120 }, viewport, size).x).toBe(8);
  });

  test("never ends up above the top of the viewport", () => {
    expect(
      widgetPosition({ left: 100, right: 200, top: 5, bottom: 690 }, viewport, size).y,
    ).toBeGreaterThanOrEqual(8);
  });
});
