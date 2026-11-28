import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sha256Hex, type Device } from "@reedr/core";

export interface CachedAudio {
  wav: Uint8Array;
  ms: number;
}

export interface CacheKeyParts {
  text: string;
  voice: string;
  seed: number;
  /** Model revision and package versions: anything that changes the audio for a seed. */
  engineId: string;
  /** Only set when the cache is configured to keep devices apart. */
  device?: Device;
}

/** Content-addressed audio on disk: the key is a hash of everything that determines the bytes. */
export class AudioCache {
  constructor(private readonly dir: string) {}

  key(parts: CacheKeyParts): string {
    return sha256Hex(
      JSON.stringify([
        "reedr-audio-v1",
        parts.text,
        parts.voice,
        parts.seed,
        parts.engineId,
        parts.device ?? null,
      ]),
    );
  }

  private paths(key: string) {
    const base = join(this.dir, key.slice(0, 2), key);
    return { wav: `${base}.wav`, meta: `${base}.json` };
  }

  async get(key: string): Promise<CachedAudio | null> {
    const { wav, meta } = this.paths(key);
    try {
      const [bytes, info] = await Promise.all([readFile(wav), readFile(meta, "utf8")]);
      return { wav: new Uint8Array(bytes), ms: (JSON.parse(info) as { ms: number }).ms };
    } catch {
      return null;
    }
  }

  /** Writes the audio, then the metadata; an entry only exists once its metadata does. */
  async put(key: string, audio: CachedAudio): Promise<void> {
    const { wav, meta } = this.paths(key);
    await mkdir(dirname(wav), { recursive: true });
    const tmp = `${wav}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, audio.wav);
    await rename(tmp, wav);
    const metaTmp = `${meta}.${process.pid}.tmp`;
    await writeFile(metaTmp, JSON.stringify({ ms: audio.ms }));
    await rename(metaTmp, meta);
  }
}
