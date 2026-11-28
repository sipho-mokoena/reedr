import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import type { Device } from "@reedr/core";
import type { BackendProbe, GenerateRequest, TtsBackend, TtsWorker, WorkerAudio } from "./ports.ts";
import { FrameDecoder, encodeFrame } from "./worker-frames.ts";

const exec = promisify(execFile);

export interface PythonBackendOptions {
  /** The worker's Python, normally `workers/kitten/.venv/bin/python`. */
  python: string;
  /** Working directory of the worker (`workers/kitten`). */
  cwd: string;
  /** How long a worker may take to load the model and report ready. */
  startTimeoutMs?: number;
}

const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });
const cudaName = (device: Device) => (device === "gpu" ? "cuda" : "cpu");

export class PythonBackend implements TtsBackend {
  constructor(private readonly options: PythonBackendOptions) {}

  async probe(): Promise<BackendProbe> {
    const { stdout } = await exec(this.options.python, ["-m", "reedr_worker", "probe"], {
      cwd: this.options.cwd,
      timeout: 120_000,
    });
    const probe = JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}") as {
      devices: Device[];
      repo: string;
      revision: string;
      voices: string[];
      versions: Record<string, string>;
    };
    const name = probe.repo.split("/").at(-1) ?? probe.repo;
    return {
      engine: `${name}@${probe.revision.slice(0, 7)}`,
      engineId: `${probe.repo}@${probe.revision}|kittenml@${probe.versions.kittenml}|torch@${probe.versions.torch}`,
      revision: probe.revision,
      voices: probe.voices,
      devices: probe.devices,
    };
  }

  start(device: Device): Promise<TtsWorker> {
    return PythonWorker.spawn(this.options, device);
  }
}

interface Pending {
  resolve: (audio: WorkerAudio) => void;
  reject: (error: Error) => void;
}

class PythonWorker implements TtsWorker {
  alive = true;
  private nextId = 0;
  private readonly pending = new Map<string, Pending>();

  private constructor(
    private readonly child: ChildProcess,
    readonly exact: boolean,
    readonly exactNote: string | undefined,
  ) {
    const decoder = new FrameDecoder();
    child.stdout?.on("data", (chunk: Buffer) => {
      for (const { header, body } of decoder.push(chunk)) this.onFrame(header, body);
    });
    child.on("exit", (code) => {
      this.alive = false;
      for (const pending of this.pending.values())
        pending.reject(new Error(`worker exited with ${code}`));
      this.pending.clear();
    });
  }

  static spawn(options: PythonBackendOptions, device: Device): Promise<PythonWorker> {
    return new Promise((resolve, reject) => {
      const child = spawn(options.python, ["-m", "reedr_worker", "--device", cudaName(device)], {
        cwd: options.cwd,
        stdio: ["pipe", "pipe", "inherit"],
      });
      const decoder = new FrameDecoder();
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`the ${device} worker did not become ready in time`));
      }, options.startTimeoutMs ?? 180_000);
      const onData = (chunk: Buffer) => {
        const [first] = decoder.push(chunk);
        if (!first) return;
        clearTimeout(timer);
        child.stdout?.off("data", onData);
        if (first.header.type !== "ready") {
          child.kill("SIGKILL");
          reject(new Error(`unexpected first frame from worker: ${JSON.stringify(first.header)}`));
          return;
        }
        resolve(
          new PythonWorker(
            child,
            first.header.exact === true,
            first.header.exactNote as string | undefined,
          ),
        );
      };
      child.stdout?.on("data", onData);
      child.on("error", reject);
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`the ${device} worker exited during start-up with ${code}`));
      });
    });
  }

  private onFrame(header: Record<string, unknown>, body: Uint8Array): void {
    const id = header.id as string | undefined;
    const pending = id ? this.pending.get(id) : undefined;
    if (!id || !pending) return;
    this.pending.delete(id);
    switch (header.type) {
      case "audio":
        pending.resolve({ wav: body, ms: header.ms as number, sha256: header.sha256 as string });
        break;
      case "cancelled":
        pending.reject(abortError());
        break;
      default:
        pending.reject(
          new Error(typeof header.message === "string" ? header.message : "worker error"),
        );
    }
  }

  generate(request: GenerateRequest, signal: AbortSignal): Promise<WorkerAudio> {
    if (signal.aborted) return Promise.reject(abortError());
    const id = `g${this.nextId++}`;
    return new Promise<WorkerAudio>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      signal.addEventListener(
        "abort",
        () => {
          // Tell the worker to stop between chunks, and stop waiting for it right away.
          this.child.stdin?.write(encodeFrame({ op: "cancel", id }));
          if (this.pending.delete(id)) reject(abortError());
        },
        { once: true },
      );
      this.child.stdin?.write(encodeFrame({ op: "generate", id, ...request }));
    });
  }

  async close(): Promise<void> {
    if (!this.alive) return;
    this.child.stdin?.write(encodeFrame({ op: "shutdown" }));
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.child.kill("SIGKILL");
        resolve();
      }, 5000);
      this.child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}
