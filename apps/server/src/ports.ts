import type { Device } from "@reedr/core";

export interface GenerateRequest {
  text: string;
  voice: string;
  seed: number;
}

export interface WorkerAudio {
  wav: Uint8Array;
  ms: number;
  sha256: string;
}

/** One loaded model on one device. Generates one thing at a time; the pool serialises calls. */
export interface TtsWorker {
  /** Whether this device gave bit-identical audio for a seed when it was checked at load. */
  /** False once the process behind it has died; the pool then starts a fresh one. */
  readonly alive: boolean;
  readonly exact: boolean;
  readonly exactNote?: string;
  /** Rejects with an AbortError when `signal` aborts, after telling the worker to stop between chunks. */
  generate(request: GenerateRequest, signal: AbortSignal): Promise<WorkerAudio>;
  close(): Promise<void>;
}

export interface BackendProbe {
  /** Shown to clients, e.g. "kitten-tts-2-mini@8e89ae2". */
  engine: string;
  /** Everything that changes the audio for a seed: model revision and package versions. Part of cache keys. */
  engineId: string;
  /** The model revision, mixed into every seed. */
  revision: string;
  voices: string[];
  devices: Device[];
}

/** The seam to the Python worker. The real one spawns processes; tests inject a fake. */
export interface TtsBackend {
  probe(): Promise<BackendProbe>;
  start(device: Device): Promise<TtsWorker>;
}
