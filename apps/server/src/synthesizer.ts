import { deriveSeed, type Device } from "@reedr/core";
import type { AudioCache } from "./audio-cache.ts";
import type { DevicePool } from "./device-pool.ts";
import type { BackendProbe } from "./ports.ts";
import type { SynthesizedPart } from "./job.ts";

export interface SynthesizerOptions {
  cacheIncludeDevice: boolean;
  cacheEnabled: boolean;
}

/** Text in, audio out: the cache first, then the device's queue. The device never changes the seed. */
export class Synthesizer {
  constructor(
    private readonly probe: BackendProbe,
    private readonly pool: DevicePool,
    private readonly cache: AudioCache,
    private readonly options: SynthesizerOptions,
  ) {}

  async synthesize(
    request: { text: string; voice: string; device: Device },
    signal: AbortSignal,
  ): Promise<SynthesizedPart> {
    const { text, voice, device } = request;
    const seed = deriveSeed(text, voice, this.probe.revision);
    const key = this.cache.key({
      text,
      voice,
      seed,
      engineId: this.probe.engineId,
      device: this.options.cacheIncludeDevice ? device : undefined,
    });
    const cached = this.options.cacheEnabled ? await this.cache.get(key) : null;
    if (cached) return cached;
    const audio = await this.pool.run(device, signal, (worker) =>
      worker.generate({ text, voice, seed }, signal),
    );
    if (this.options.cacheEnabled) await this.cache.put(key, { wav: audio.wav, ms: audio.ms });
    return { wav: audio.wav, ms: audio.ms };
  }
}
