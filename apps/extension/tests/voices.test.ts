import { describe, expect, test } from "vite-plus/test";
import { voiceLook, voiceList } from "../src/lib/voices.ts";

describe("voiceLook", () => {
  test("is the same for the same name every time", () => {
    expect(voiceLook("Diana")).toEqual(voiceLook("Diana"));
  });

  test("gives different voices different hues", () => {
    const hues = ["Diana", "Serena", "Grace", "Otis", "Max", "Danny"].map((v) => voiceLook(v).hue);
    expect(new Set(hues).size).toBe(hues.length);
  });

  test("hues stay on the wheel and avoid the muddy olive band (75–135)", () => {
    for (const name of [
      "Diana",
      "Serena",
      "Grace",
      "Martha",
      "Eleanor",
      "Iris",
      "Edith",
      "Otis",
      "Vincent",
      "Max",
      "Danny",
    ]) {
      const { hue } = voiceLook(name);
      expect(hue < 75 || hue >= 135).toBe(true);
    }
    for (const name of ["", "A", "Vincent", "Ünïcødé"]) {
      expect(voiceLook(name).hue).toBeGreaterThanOrEqual(0);
      expect(voiceLook(name).hue).toBeLessThan(360);
    }
  });

  test("the avatar shows the first letter", () => {
    expect(voiceLook("eleanor").initial).toBe("E");
    expect(voiceLook("").initial).toBe("?");
  });

  test("KittenTTS's English voices are described (for the tooltip); others are not", () => {
    expect(voiceLook("Diana").description).toBe("Stern military officer (female)");
    expect(voiceLook("Otis").description).toBe("Rumbling blues musician (male)");
    expect(voiceLook("Zed").description).toBeNull();
  });
});

describe("voiceList", () => {
  test("keeps the saved voice selectable before the server has listed its voices", () => {
    expect(voiceList("Diana", [])).toEqual(["Diana"]);
    expect(voiceList("Diana", ["Otis", "Diana"])).toEqual(["Otis", "Diana"]);
    expect(voiceList("Zed", ["Otis"])).toEqual(["Zed", "Otis"]);
  });
});
