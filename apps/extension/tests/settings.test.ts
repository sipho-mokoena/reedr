import { describe, expect, test } from "vite-plus/test";
import {
  DEFAULT_SETTINGS,
  normalizeServerUrl,
  rememberDevice,
  deviceFor,
} from "../src/lib/settings.ts";

describe("normalizeServerUrl", () => {
  test.each([
    ["ws://127.0.0.1:18026/ws", "ws://127.0.0.1:18026/ws"],
    ["127.0.0.1:18026", "ws://127.0.0.1:18026/ws"],
    ["localhost:18026", "ws://localhost:18026/ws"],
    ["http://localhost:18026", "ws://localhost:18026/ws"],
    ["https://box.tail1234.ts.net", "wss://box.tail1234.ts.net/ws"],
    ["box.tail1234.ts.net", "wss://box.tail1234.ts.net/ws"],
    ["wss://box.tail1234.ts.net/", "wss://box.tail1234.ts.net/ws"],
    ["  wss://box.ts.net/ws  ", "wss://box.ts.net/ws"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeServerUrl(input)).toBe(expected);
  });

  test("a loopback host with no scheme is plain ws, everything else is wss", () => {
    expect(normalizeServerUrl("127.0.0.1")).toBe("ws://127.0.0.1/ws");
    expect(normalizeServerUrl("example.com")).toBe("wss://example.com/ws");
  });

  test("rejects an empty or unusable address", () => {
    expect(normalizeServerUrl("")).toBeNull();
    expect(normalizeServerUrl("   ")).toBeNull();
    expect(normalizeServerUrl("ftp://nope")).toBeNull();
  });
});

describe("device is remembered per server", () => {
  test("defaults to auto", () => {
    expect(deviceFor(DEFAULT_SETTINGS, "ws://a/ws")).toBe("auto");
  });

  test("each server keeps its own choice", () => {
    const one = rememberDevice(DEFAULT_SETTINGS, "ws://a/ws", "gpu");
    const two = rememberDevice(one, "ws://b/ws", "cpu");
    expect(deviceFor(two, "ws://a/ws")).toBe("gpu");
    expect(deviceFor(two, "ws://b/ws")).toBe("cpu");
    expect(deviceFor(two, "ws://c/ws")).toBe("auto");
  });

  test("does not mutate the settings it is given", () => {
    const before = JSON.stringify(DEFAULT_SETTINGS);
    rememberDevice(DEFAULT_SETTINGS, "ws://a/ws", "gpu");
    expect(JSON.stringify(DEFAULT_SETTINGS)).toBe(before);
  });
});
