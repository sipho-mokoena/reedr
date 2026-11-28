import { describe, expect, test } from "vite-plus/test";
import { deriveSeed, sha256Hex } from "../src/index.ts";

describe("sha256Hex", () => {
  test("matches the published FIPS 180-2 vectors", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  test("hashes UTF-8 bytes, not UTF-16 code units", () => {
    // printf 'héllo ✓' | sha256sum
    expect(sha256Hex("héllo ✓")).toBe(
      "5657cdef8a85a584e0e961e6f8247cf5d3f8ed21496ed6fdbcfd43a761e94245",
    );
  });
});

describe("deriveSeed", () => {
  const rev = "8e89ae2a718ee4bb893c67d67657e520e6112faf";

  test("is a safe, non-negative integer", () => {
    const seed = deriveSeed("Hello there.", "Diana", rev);
    expect(Number.isSafeInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
  });

  test("is stable: the same inputs always give the same seed", () => {
    // Pinned literal: changing the derivation silently re-voices every cached sentence.
    expect(deriveSeed("Hello there.", "Diana", rev)).toBe(167099141323768);
  });

  test("changes with the text, the voice and the model revision", () => {
    const base = deriveSeed("Hello there.", "Diana", rev);
    expect(deriveSeed("Hello there!", "Diana", rev)).not.toBe(base);
    expect(deriveSeed("Hello there.", "Otis", rev)).not.toBe(base);
    expect(deriveSeed("Hello there.", "Diana", "other")).not.toBe(base);
  });

  test("does not confuse field boundaries", () => {
    expect(deriveSeed("ab", "c", rev)).not.toBe(deriveSeed("a", "bc", rev));
  });
});

// 167099141323768 = first 6 bytes (big-endian) of
// printf 'reedr-seed-v1\0Hello there.\0Diana\08e89ae2a718ee4bb893c67d67657e520e6112faf' | sha256sum
