import { describe, expect, test } from "vite-plus/test";
import {
  SPEED_PRESETS,
  clampSpeed,
  formatDuration,
  formatSpeed,
  nudgeSpeed,
  speedFraction,
  timeLeftMinutes,
  wordsPerMinute,
} from "../src/lib/speed.ts";

describe("speed", () => {
  test("presets cover the range the audio supports, slowest to fastest", () => {
    expect(SPEED_PRESETS).toEqual([0.75, 1, 1.25, 1.5, 2, 3]);
  });

  test("clamps to 0.75–3 and snaps to the slider's 0.05 grid", () => {
    expect(clampSpeed(0.5)).toBe(0.75);
    expect(clampSpeed(3.4)).toBe(3);
    expect(clampSpeed(1.2349)).toBe(1.25);
    expect(clampSpeed(1.1 + 0.2)).toBe(1.3); // no floating point dust
  });

  test("− and + move to the next tenth, and stop at the ends", () => {
    expect(nudgeSpeed(1, 1)).toBe(1.1);
    expect(nudgeSpeed(1.25, 1)).toBe(1.3);
    expect(nudgeSpeed(1.25, -1)).toBe(1.2);
    expect(nudgeSpeed(0.8, -1)).toBe(0.75);
    expect(nudgeSpeed(0.75, -1)).toBe(0.75);
    expect(nudgeSpeed(0.75, 1)).toBe(0.8);
    expect(nudgeSpeed(2.95, 1)).toBe(3);
    expect(nudgeSpeed(3, 1)).toBe(3);
  });

  test("shown with one decimal at least, as in 1.0× and 1.25×", () => {
    expect(formatSpeed(1)).toBe("1.0×");
    expect(formatSpeed(1.25)).toBe("1.25×");
    expect(formatSpeed(3)).toBe("3.0×");
    expect(formatSpeed(0.75)).toBe("0.75×");
    expect(formatSpeed(1.3)).toBe("1.3×");
  });

  test("words per minute from the voice's measured pace at 1× (about 190)", () => {
    expect(wordsPerMinute(1)).toBe(190);
    expect(wordsPerMinute(1.5)).toBe(285);
    expect(wordsPerMinute(0.75)).toBe(143);
  });

  test("where a speed sits on the slider, 0 at the slowest and 1 at the fastest", () => {
    expect(speedFraction(0.75)).toBe(0);
    expect(speedFraction(3)).toBe(1);
    expect(speedFraction(1.875)).toBeCloseTo(0.5);
  });

  test("time left: words remaining at the current pace", () => {
    expect(timeLeftMinutes(1900, 1)).toBeCloseTo(10);
    expect(timeLeftMinutes(1900, 2)).toBeCloseTo(5);
    expect(timeLeftMinutes(0, 1)).toBe(0);
  });

  test("time left reads as a short duration", () => {
    expect(formatDuration(0.2)).toBe("<1 min");
    expect(formatDuration(1.4)).toBe("1 min");
    expect(formatDuration(12.6)).toBe("13 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(95)).toBe("1 h 35 min");
  });
});
