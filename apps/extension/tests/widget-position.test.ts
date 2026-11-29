import { describe, expect, test } from "vite-plus/test";
import { widgetPosition } from "../src/content/widget-position.ts";

const viewport = { width: 1000, height: 700 };
const size = { width: 32, height: 32 };

describe("widgetPosition: the round listen button beside the end of the selection", () => {
  test("just right of the selection's last line, centred on it (it covers no selected text)", () => {
    expect(
      widgetPosition({ left: 300, right: 420, top: 200, bottom: 220 }, viewport, size),
    ).toEqual({ x: 426, y: 194 });
  });

  test("when the line runs to the right edge it goes under the end of the selection", () => {
    expect(
      widgetPosition({ left: 300, right: 980, top: 200, bottom: 220 }, viewport, size),
    ).toEqual({ x: 980 - 32, y: 226 });
  });

  test("and above it when there is no room below either", () => {
    expect(
      widgetPosition({ left: 300, right: 980, top: 660, bottom: 690 }, viewport, size),
    ).toEqual({ x: 980 - 32, y: 660 - 32 - 6 });
  });

  test("keeps clear of the reading dock on the right", () => {
    const at = widgetPosition({ left: 300, right: 900, top: 200, bottom: 220 }, viewport, size, 80);
    expect(at.x + size.width).toBeLessThanOrEqual(1000 - 80);
  });

  test("never leaves the viewport", () => {
    const at = widgetPosition({ left: -50, right: -10, top: -40, bottom: -20 }, viewport, size);
    expect(at.x).toBeGreaterThanOrEqual(8);
    expect(at.y).toBeGreaterThanOrEqual(8);
  });
});
