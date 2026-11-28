import type { Device } from "@reedr/core";
import { sha256Hex } from "@reedr/core";
import type {
  BackendProbe,
  GenerateRequest,
  TtsBackend,
  TtsWorker,
  WorkerAudio,
} from "../ports.ts";

export interface FakeOptions {
  devices?: Device[];
  delayMs?: number;
  failOn?: string[];
  /** Texts that kill the worker (as a crashed process would). */
  crashOn?: string[];
  exact?: Partial<Record<Device, boolean>>;
}

export interface FakeCall {
  device: Device;
  text: string;
  voice: string;
  seed: number;
  outcome: "ok" | "cancelled" | "error";
}

/** A deterministic worker: the audio is a pure function of (text, voice, seed), never of the device. */
export class FakeBackend implements TtsBackend {
  readonly calls: FakeCall[] = [];
  readonly active: Record<string, number> = {};
  readonly maxConcurrent: Record<string, number> = {};
  readonly loaded = new Set<Device>();

  constructor(private readonly options: FakeOptions = {}) {}

  async probe(): Promise<BackendProbe> {
    return {
      engine: "kitten-tts-2-mini@8e89ae2",
      engineId: "fake-engine-1",
      revision: "8e89ae2a718ee4bb893c67d67657e520e6112faf",
      voices: [
        "Eleanor",
        "Martha",
        "Serena",
        "Iris",
        "Grace",
        "Edith",
        "Diana",
        "Otis",
        "Vincent",
        "Max",
        "Danny",
      ],
      devices: this.options.devices ?? ["cpu", "gpu"],
    };
  }

  async start(device: Device): Promise<TtsWorker> {
    this.loaded.add(device);
    const worker = {
      alive: true,
      exact: this.options.exact?.[device] ?? true,
      generate: (request: GenerateRequest, signal: AbortSignal) =>
        this.generate(device, request, signal).catch((error: Error) => {
          if (this.options.crashOn?.includes(request.text)) worker.alive = false;
          throw error;
        }),
      close: async () => {
        this.loaded.delete(device);
      },
    };
    return worker;
  }

  private async generate(
    device: Device,
    request: GenerateRequest,
    signal: AbortSignal,
  ): Promise<WorkerAudio> {
    const key = device;
    this.active[key] = (this.active[key] ?? 0) + 1;
    this.maxConcurrent[key] = Math.max(this.maxConcurrent[key] ?? 0, this.active[key]);
    const record = (outcome: FakeCall["outcome"]) =>
      this.calls.push({
        device,
        text: request.text,
        voice: request.voice,
        seed: request.seed,
        outcome,
      });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, this.options.delayMs ?? 5);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          },
          { once: true },
        );
      });
      if (
        this.options.failOn?.includes(request.text) ||
        this.options.crashOn?.includes(request.text)
      )
        throw new Error(`fake failure for "${request.text}"`);
      const wav = fakeWav(request);
      record("ok");
      return {
        wav,
        ms: 100 * Math.max(1, request.text.split(/\s+/).length),
        sha256: sha256Hex(new TextDecoder("latin1").decode(wav)),
      };
    } catch (error) {
      record((error as Error).name === "AbortError" ? "cancelled" : "error");
      throw error;
    } finally {
      this.active[key] = (this.active[key] ?? 1) - 1;
    }
  }
}

/** Samples per word of fake speech: 100 ms at 24 kHz. */
const SAMPLES_PER_WORD = 2400;

/**
 * A real, decodable WAV (mono, 16-bit, 24 kHz): quiet noise seeded by the request, 100 ms per word.
 * Equal requests give equal bytes, so tests can compare audio the way they would compare the real thing.
 */
export function fakeWav(request: GenerateRequest): Uint8Array {
  const samples = SAMPLES_PER_WORD * Math.max(1, request.text.split(/\s+/).length);
  const out = new Uint8Array(44 + samples * 2);
  const view = new DataView(out.buffer);
  const ascii = (offset: number, text: string) => out.set(new TextEncoder().encode(text), offset);
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples * 2, true);
  let state = (request.seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < samples; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0; // a small LCG: deterministic, no Math.random
    view.setInt16(44 + i * 2, ((state >>> 16) & 0xff) - 128, true);
  }
  return out;
}
