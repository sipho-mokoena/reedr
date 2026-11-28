import { sha256Bytes } from "./sha256.ts";

const SEED_VERSION = "reedr-seed-v1";

/**
 * The sampling seed for one sentence: a hash of what is being said, who says it and which model
 * says it. It deliberately ignores where the sentence sits in the job, so the same sentence
 * sounds the same however the user reached it (play from the start, seek, reconnect, replay).
 *
 * 48 bits, so it survives JSON as a safe integer and still fits `torch.manual_seed`.
 */
export function deriveSeed(text: string, voice: string, modelRevision: string): number {
  const bytes = sha256Bytes(
    new TextEncoder().encode([SEED_VERSION, text, voice, modelRevision].join("\0")),
  );
  let seed = 0;
  for (let i = 0; i < 6; i++) seed = seed * 256 + (bytes[i] as number);
  return seed;
}
