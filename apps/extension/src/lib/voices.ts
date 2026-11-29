/**
 * The server lists voices by name only. For the voice picker each name gets a stable colour and an initial;
 * KittenTTS 2's English voices also have a description (from the model's config.json), shown as a tooltip.
 */
const DESCRIPTIONS: Record<string, string> = {
  Eleanor: "Somber historian (female)",
  Martha: "Weathered radio journalist (female)",
  Serena: "Gentle yoga instructor (female)",
  Iris: "Hushed museum guide (female)",
  Grace: "Soothing nurse (female)",
  Edith: "Elderly grandmother soft (female)",
  Diana: "Stern military officer (female)",
  Otis: "Rumbling blues musician (male)",
  Vincent: "Hushed museum guide (male)",
  Max: "Energetic sports announcer (male)",
  Danny: "Cheerful podcast host (male)",
};

export interface VoiceLook {
  initial: string;
  /** 0–359: the avatar's gradient runs from this hue. */
  hue: number;
  description: string | null;
}

/** FNV-1a, so a name always lands on the same hue. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const char of text) {
    h ^= char.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Hues from 75 to 135 come out olive and muddy at avatar lightness, so the wheel skips them. */
const SKIP = { from: 75, width: 60 };

export function voiceLook(name: string): VoiceLook {
  const h = hash(name) % (360 - SKIP.width);
  return {
    initial: name.trim().charAt(0).toUpperCase() || "?",
    hue: h < SKIP.from ? h : h + SKIP.width,
    description: DESCRIPTIONS[name] ?? null,
  };
}

/** The voices to offer: the server's, plus the saved one if the server has not listed it (yet). */
export const voiceList = (saved: string, offered: string[]): string[] =>
  offered.includes(saved) ? offered : [saved, ...offered];
