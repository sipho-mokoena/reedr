import { describe, expect, test } from "vite-plus/test";
import { dockControls, sheetPlacement, startsCollapsed } from "../src/lib/dock.ts";
import { views } from "../src/components/player/fixtures.ts";

describe("dockControls: only the buttons that make sense now", () => {
  test("nothing on the page while idle", () => {
    expect(dockControls(views.idle).visible).toBe(false);
  });

  test("playing: pause, steps, and progress through the reading", () => {
    expect(dockControls(views.playing)).toEqual({
      visible: true,
      primary: "pause",
      busy: false,
      steps: { prev: true, next: true },
      progress: 3 / 12,
    });
  });

  test("buffering is a pause button that shows it is waiting", () => {
    expect(dockControls(views.buffering)).toMatchObject({ primary: "pause", busy: true });
  });

  test("paused: resume", () => {
    expect(dockControls(views.paused).primary).toBe("resume");
  });

  test("at the first sentence there is no going back", () => {
    const view = { ...views.playing, can: { ...views.playing.can, prev: false } };
    expect(dockControls(view).steps).toEqual({ prev: false, next: true });
  });

  test("error: retry, no steps and no progress", () => {
    expect(dockControls(views.error)).toEqual({
      visible: true,
      primary: "retry",
      busy: false,
      steps: null,
      progress: null,
    });
  });
});

describe("startsCollapsed", () => {
  test("a short window shows only the play button until expanded", () => {
    expect(startsCollapsed(380)).toBe(true);
    expect(startsCollapsed(800)).toBe(false);
  });
});

describe("sheetPlacement: a sheet opens beside the dock, next to the button that opened it", () => {
  const viewport = { width: 1200, height: 800 };
  const sheet = { width: 300, height: 260 };

  test("to the left of the dock, centred on the button", () => {
    expect(sheetPlacement({ anchorY: 400, dockLeft: 1130, sheet, viewport })).toEqual({
      left: 1130 - 12 - 300,
      top: 400 - 130,
      maxHeight: 800 - 16,
    });
  });

  test("kept inside the viewport at the top and the bottom", () => {
    expect(sheetPlacement({ anchorY: 40, dockLeft: 1130, sheet, viewport }).top).toBe(8);
    expect(sheetPlacement({ anchorY: 790, dockLeft: 1130, sheet, viewport }).top).toBe(
      800 - 260 - 8,
    );
  });

  test("a sheet taller than the window starts at the top and scrolls", () => {
    const tall = sheetPlacement({
      anchorY: 100,
      dockLeft: 300,
      sheet: { width: 300, height: 900 },
      viewport: { width: 400, height: 500 },
    });
    expect(tall.top).toBe(8);
    expect(tall.maxHeight).toBe(484);
  });

  test("in a narrow window it never goes off the left edge", () => {
    expect(
      sheetPlacement({ anchorY: 200, dockLeft: 250, sheet, viewport: { width: 320, height: 600 } })
        .left,
    ).toBe(8);
  });
});
