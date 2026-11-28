import {
  PROTOCOL_CLOSE,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from "@reedr/core";
import type { Device } from "@reedr/core";
import type { DevicePool } from "./device-pool.ts";
import type { Synthesizer } from "./synthesizer.ts";
import { Job } from "./job.ts";
import { FALLBACK_NOTICE, Preprocessor } from "./llm/preprocessor.ts";
import type { BackendProbe } from "./ports.ts";
import type { Rewriter } from "./llm/cache.ts";
import type { ServerConfig } from "./config.ts";

export interface Transport {
  send(message: ServerMessage): void;
  sendBinary(data: Uint8Array): void;
  close(code: number, reason: string): void;
}

export interface SessionDeps {
  config: ServerConfig;
  probe: BackendProbe;
  pool: DevicePool;
  synthesizer: Synthesizer;
  llm: { available: boolean; rewriter: Rewriter; timeoutMs: number };
  transport: Transport;
}

/** One WebSocket connection: the auth gate, then the jobs the client starts. */
export class Session {
  private authenticated = false;
  private closed = false;
  private readonly jobs = new Map<string, Job>();

  constructor(private readonly deps: SessionDeps) {}

  onMessage(raw: string): void {
    if (this.closed) return;
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      this.closeWith(
        this.authenticated ? PROTOCOL_CLOSE.badMessage : PROTOCOL_CLOSE.badToken,
        parsed.error,
      );
      return;
    }
    const message = parsed.value;
    if (!this.authenticated) {
      if (message.type !== "hello" || message.token !== this.deps.config.token) {
        this.closeWith(PROTOCOL_CLOSE.badToken, "bad token");
        return;
      }
      this.authenticated = true;
      this.sendReady();
      return;
    }
    this.handle(message);
  }

  onMalformed(reason: string): void {
    this.closeWith(
      this.authenticated ? PROTOCOL_CLOSE.badMessage : PROTOCOL_CLOSE.badToken,
      reason,
    );
  }

  onClose(): void {
    this.closed = true;
    for (const job of this.jobs.values()) job.cancel();
    this.jobs.clear();
  }

  private handle(message: ClientMessage): void {
    switch (message.type) {
      case "speak":
        this.speak(message);
        break;
      case "append":
        this.jobs.get(message.job)?.append(message.sentences);
        break;
      case "played":
        this.jobs.get(message.job)?.markPlayed(message.i);
        break;
      case "seek":
        this.jobs.get(message.job)?.seek(message.i);
        break;
      case "cancel":
        this.jobs.get(message.job)?.cancel();
        this.jobs.delete(message.job);
        break;
      case "hello":
        break;
    }
  }

  private resolveDevice(job: string, choice: "auto" | "cpu" | "gpu"): Device {
    const { probe, transport } = this.deps;
    const hasGpu = probe.devices.includes("gpu");
    if (choice === "gpu" && !hasGpu) {
      transport.send({ type: "notice", job, message: "GPU unavailable, using the CPU" });
      return "cpu";
    }
    return choice === "auto" ? (hasGpu ? "gpu" : "cpu") : choice;
  }

  private speak(message: Extract<ClientMessage, { type: "speak" }>): void {
    const { probe, synthesizer, config, transport } = this.deps;
    this.jobs.get(message.job)?.cancel();
    this.jobs.delete(message.job);
    if (!probe.voices.includes(message.voice)) {
      transport.send({
        type: "error",
        job: message.job,
        message: `unknown voice "${message.voice}"`,
      });
      return;
    }
    const device = this.resolveDevice(message.job, message.device);
    const voice = message.voice;
    const wantsAi = message.preprocess;
    if (wantsAi && !this.deps.llm.available) {
      transport.send({ type: "notice", job: message.job, message: FALLBACK_NOTICE });
    }
    const { llm } = this.deps;
    const job = new Job(
      message.job,
      {
        synthesize: (text, signal) => synthesizer.synthesize({ text, voice, device }, signal),
        send: (m) => {
          if (!this.closed) transport.send(m);
        },
        sendBinary: (data) => {
          if (!this.closed) transport.sendBinary(data);
        },
      },
      {
        from: message.from,
        lookahead: config.lookahead,
        // Sentences before `from` stay in: they are the context of the AI cleanup's window.
        sentences: message.sentences,
        preprocess:
          wantsAi && llm.available
            ? (source, jobSignal) => {
                const preprocessor = new Preprocessor(source, {
                  rewriter: llm.rewriter,
                  timeoutMs: llm.timeoutMs,
                  blocks: message.blocks ?? [],
                  signal: jobSignal,
                  notify: (text) => {
                    if (!this.closed)
                      transport.send({ type: "notice", job: message.job, message: text });
                  },
                });
                return (i) => preprocessor.prepare(i);
              }
            : undefined,
      },
    );
    this.jobs.set(message.job, job);
    job.start();
  }

  private sendReady(): void {
    const { probe, pool, config } = this.deps;
    this.deps.transport.send({
      type: "ready",
      engine: probe.engine,
      voices: probe.voices,
      devices: probe.devices,
      llm: this.deps.llm.available,
      exact: pool.exact(),
    });
    void config;
  }

  private closeWith(code: number, reason: string): void {
    this.closed = true;
    this.deps.transport.close(code, reason.slice(0, 100));
  }
}
