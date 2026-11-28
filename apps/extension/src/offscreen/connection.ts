import { parseServerMessage, type ClientMessage, type ServerMessage } from "@reedr/core";

export const CLIENT_NAME = "reedr-extension/0.1.0";

/** The slice of WebSocket this module uses, so tests can drive it without a network. */
export interface SocketLike {
  binaryType: "arraybuffer" | "blob";
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: (() => void) | null;
}

type Ready = Extract<ServerMessage, { type: "ready" }>;
type AudioHeader = Extract<ServerMessage, { type: "audio" }>;

export interface ConnectionHandlers {
  onConnected(ready: Ready): void;
  onDisconnected(code: number): void;
  onAudio(header: AudioHeader, wav: Uint8Array): void;
  onMessage(message: ServerMessage): void;
}

/** The client side of protocol v1: hello first, JSON control messages, a binary WAV after each audio header. */
export class ServerConnection {
  private socket: SocketLike | null = null;
  private open = false;
  private pendingHeader: AudioHeader | null = null;

  constructor(
    private readonly createSocket: (url: string) => SocketLike,
    private readonly handlers: ConnectionHandlers,
  ) {}

  get isOpen(): boolean {
    return this.open;
  }

  connect(url: string, token: string): void {
    this.close();
    const socket = this.createSocket(url);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    const current = () => this.socket === socket; // events from a replaced socket are ignored
    socket.onopen = () => {
      if (current()) socket.send(JSON.stringify({ type: "hello", token, client: CLIENT_NAME }));
    };
    socket.onmessage = (event) => {
      if (current()) this.receive(event.data);
    };
    socket.onclose = (event) => {
      if (!current()) return;
      this.socket = null;
      this.open = false;
      this.pendingHeader = null;
      this.handlers.onDisconnected(event.code);
    };
    socket.onerror = () => undefined; // a close event always follows
  }

  send(message: ClientMessage): boolean {
    if (!this.socket || !this.open) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    this.open = false;
    this.pendingHeader = null;
    if (socket) socket.close();
  }

  private receive(data: unknown): void {
    if (typeof data === "string") {
      const parsed = parseServerMessage(data);
      if (!parsed.ok) return;
      const message = parsed.value;
      if (message.type === "ready") {
        this.open = true;
        this.handlers.onConnected(message);
      } else if (message.type === "audio") {
        this.pendingHeader = message;
      } else {
        this.handlers.onMessage(message);
      }
      return;
    }
    const header = this.pendingHeader;
    this.pendingHeader = null;
    if (!header) return;
    const bytes =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : null;
    if (bytes) this.handlers.onAudio(header, bytes);
  }
}

/** Reconnect delays: straight away, then 0.5 s doubling up to 15 s. */
export class Backoff {
  private failures = 0;

  next(): number {
    const delay = this.failures === 0 ? 0 : Math.min(15_000, 500 * 2 ** (this.failures - 1));
    this.failures++;
    return delay;
  }

  reset(): void {
    this.failures = 0;
  }
}
