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
      return { wav, ms: 100 * request.text.split(/\s+/).length, sha256: sha256Hex(String(wav)) };
    } catch (error) {
      record((error as Error).name === "AbortError" ? "cancelled" : "error");
      throw error;
    } finally {
      this.active[key] = (this.active[key] ?? 1) - 1;
    }
  }
}

/** A tiny valid-looking WAV whose payload encodes the request, so equal requests give equal bytes. */
export function fakeWav(request: GenerateRequest): Uint8Array {
  const payload = new TextEncoder().encode(`${request.seed}|${request.voice}|${request.text}`);
  const out = new Uint8Array(44 + payload.length);
  out.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, 36 + payload.length, true);
  out.set(new TextEncoder().encode("WAVEfmt "), 8);
  out.set(payload, 44);
  return out;
}
