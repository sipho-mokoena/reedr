import type { Device } from "@reedr/core";
import type { TtsBackend, TtsWorker } from "./ports.ts";

interface Queued {
  signal: AbortSignal;
  task: (worker: TtsWorker) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });

class DeviceLane {
  worker: TtsWorker | null = null;
  loading: Promise<TtsWorker> | null = null;
  queue: Queued[] = [];
  running = false;
  idleTimer: ReturnType<typeof setTimeout> | null = null;
  exact: boolean | null = null;
}

/**
 * One worker per device, loaded on first use and unloaded after `idleUnloadMs` of quiet, with a FIFO
 * queue per device so a device only ever runs one generation. Devices run independently of each other.
 */
export class DevicePool {
  private readonly lanes = new Map<Device, DeviceLane>();

  constructor(
    private readonly backend: TtsBackend,
    private readonly idleUnloadMs: number,
  ) {}

  private lane(device: Device): DeviceLane {
    let lane = this.lanes.get(device);
    if (!lane) this.lanes.set(device, (lane = new DeviceLane()));
    return lane;
  }

  /** Queue `task` on `device`. Rejects with an AbortError if `signal` aborts first. */
  run<T>(device: Device, signal: AbortSignal, task: (worker: TtsWorker) => Promise<T>): Promise<T> {
    const lane = this.lane(device);
    if (lane.idleTimer) {
      clearTimeout(lane.idleTimer);
      lane.idleTimer = null;
    }
    return new Promise<T>((resolve, reject) => {
      lane.queue.push({ signal, task, resolve: resolve as (v: unknown) => void, reject });
      void this.drain(device, lane);
    });
  }

  private async drain(device: Device, lane: DeviceLane): Promise<void> {
    if (lane.running) return;
    lane.running = true;
    try {
      for (let next = lane.queue.shift(); next; next = lane.queue.shift()) {
        if (next.signal.aborted) {
          next.reject(abortError());
          continue;
        }
        try {
          const worker = await this.load(device, lane);
          next.resolve(await next.task(worker));
        } catch (error) {
          next.reject(error);
        }
      }
    } finally {
      lane.running = false;
    }
    this.armIdleTimer(device, lane);
  }

  private async load(device: Device, lane: DeviceLane): Promise<TtsWorker> {
    if (lane.worker && !lane.worker.alive) lane.worker = null; // it died; start a fresh one
    if (lane.worker) return lane.worker;
    lane.loading ??= this.backend.start(device).then((worker) => {
      lane.worker = worker;
      lane.exact = worker.exact;
      return worker;
    });
    try {
      return await lane.loading;
    } finally {
      lane.loading = null;
    }
  }

  private armIdleTimer(device: Device, lane: DeviceLane): void {
    if (!lane.worker || lane.queue.length > 0 || this.idleUnloadMs <= 0) return;
    lane.idleTimer = setTimeout(() => {
      const worker = lane.worker;
      lane.worker = null;
      lane.idleTimer = null;
      if (worker) void worker.close();
    }, this.idleUnloadMs);
    void device;
  }

  loaded(): Device[] {
    return [...this.lanes].filter(([, lane]) => lane.worker).map(([device]) => device);
  }

  /** What each device reported about bit-exactness; null until it has been loaded once. */
  exact(): Partial<Record<Device, boolean | null>> {
    return Object.fromEntries(
      (["cpu", "gpu"] as const).map((device) => [device, this.lanes.get(device)?.exact ?? null]),
    );
  }

  async close(): Promise<void> {
    for (const lane of this.lanes.values()) {
      if (lane.idleTimer) clearTimeout(lane.idleTimer);
      const worker = lane.worker;
      lane.worker = null;
      if (worker) await worker.close();
    }
  }
}
