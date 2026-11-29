import { describe, expect, test } from "vite-plus/test";
import { toastFor } from "../src/lib/toast.ts";

describe("toastFor: a notice in two to four words, with an icon kind", () => {
  test.each([
    ["notice", "GPU unavailable, using the CPU", "gpu", "GPU unavailable"],
    ["notice", "AI cleanup unavailable, reading the rule-based text instead.", "ai", "No AI"],
    [
      "error",
      "The server rejected the token. Check it in the reedr options.",
      "token",
      "Wrong token",
    ],
    ["error", "Could not reach the server.", "offline", "Can't reach server"],
    ["error", "The server did not answer in time.", "offline", "Can't reach server"],
    ["notice", "There is nothing to read here.", "empty", "Nothing to read"],
    ["notice", "Skipped a sentence: the model produced no audio.", "skip", "Sentence skipped"],
    ["error", 'unknown voice "Zed"', "voice", "Unknown voice"],
  ] as const)("%s %j → %s %j", (level, message, kind, text) => {
    expect(toastFor({ level, message })).toEqual({ level, kind, text, detail: message });
  });

  test("anything else keeps its level and a generic short text; the full message stays as the detail", () => {
    expect(toastFor({ level: "error", message: "worker crashed: CUDA OOM" })).toEqual({
      level: "error",
      kind: "error",
      text: "Server error",
      detail: "worker crashed: CUDA OOM",
    });
    expect(toastFor({ level: "notice", message: "Something new" }).text).toBe("Something new");
  });

  test("an unknown long notice is cut to four words", () => {
    expect(toastFor({ level: "notice", message: "The quick brown fox jumps over." }).text).toBe(
      "The quick brown fox…",
    );
  });
});
