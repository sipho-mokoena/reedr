import {
  PROTOCOL_CLOSE,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from "@reedr/core";
import type { DevicePool } from "./device-pool.ts";
import type { BackendProbe } from "./ports.ts";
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
  transport: Transport;
}

/** One WebSocket connection: the auth gate, then the jobs the client starts. */
export class Session {
  private authenticated = false;
  private closed = false;

  constructor(private readonly deps: SessionDeps) {}

  onMessage(raw: string): void {
    if (this.closed) return;
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      this.closeWith(this.authenticated ? PROTOCOL_CLOSE.badMessage : PROTOCOL_CLOSE.badToken, parsed.error);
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
    this.closeWith(this.authenticated ? PROTOCOL_CLOSE.badMessage : PROTOCOL_CLOSE.badToken, reason);
  }

  onClose(): void {
    this.closed = true;
  }

  private handle(_message: ClientMessage): void {
    // Jobs arrive in the next slice.
  }

  private sendReady(): void {
    const { probe, pool, config } = this.deps;
    this.deps.transport.send({
      type: "ready",
      engine: probe.engine,
      voices: probe.voices,
      devices: probe.devices,
      llm: false,
      exact: pool.exact(),
    });
    void config;
  }

  private closeWith(code: number, reason: string): void {
    this.closed = true;
    this.deps.transport.close(code, reason.slice(0, 100));
  }
}
