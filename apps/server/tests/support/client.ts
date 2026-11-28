import type { ClientMessage, ServerMessage } from "@reedr/core";

export interface Audio {
  header: Extract<ServerMessage, { type: "audio" }>;
  wav: Uint8Array;
}

/** A WebSocket test client: records JSON messages and pairs each audio header with its binary frame. */
export class TestClient {
  readonly messages: ServerMessage[] = [];
  readonly audio: Audio[] = [];
  closed: { code: number; reason: string } | null = null;
  private waiters: (() => void)[] = [];
  private pendingHeader: Extract<ServerMessage, { type: "audio" }> | null = null;

  private constructor(private readonly socket: WebSocket) {
    socket.binaryType = "arraybuffer";
    socket.addEventListener("message", (event) => {
      if (typeof event.data === "string") {
        const message = JSON.parse(event.data) as ServerMessage;
        this.messages.push(message);
        if (message.type === "audio") this.pendingHeader = message;
      } else if (this.pendingHeader) {
        this.audio.push({
          header: this.pendingHeader,
          wav: new Uint8Array(event.data as ArrayBuffer),
        });
        this.pendingHeader = null;
      } else {
        throw new Error("binary frame without an audio header");
      }
      this.wake();
    });
    socket.addEventListener("close", (event) => {
      this.closed = { code: event.code, reason: event.reason };
      this.wake();
    });
  }

  static open(url: string): Promise<TestClient> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const client = new TestClient(socket);
      socket.addEventListener("open", () => resolve(client));
      socket.addEventListener("error", () => reject(new Error(`could not connect to ${url}`)));
    });
  }

  /** Connect and authenticate; resolves after `ready`. */
  static async connect(url: string, token: string): Promise<TestClient> {
    const client = await TestClient.open(url);
    client.send({ type: "hello", token, client: "test" });
    await client.waitFor(() => client.messages.some((m) => m.type === "ready"));
    return client;
  }

  send(message: ClientMessage | Record<string, unknown>): void {
    this.socket.send(JSON.stringify(message));
  }

  sendRaw(text: string): void {
    this.socket.send(text);
  }

  close(): void {
    this.socket.close();
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const waiter of waiters) waiter();
  }

  /** Resolves when `condition` holds; rejects after `timeoutMs` with what was received. */
  waitFor(condition: () => boolean, timeoutMs = 5000): Promise<void> {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (condition()) {
          clearTimeout(timer);
          resolve();
          return true;
        }
        return false;
      };
      const timer = setTimeout(() => {
        reject(
          new Error(
            `timed out. received: ${JSON.stringify(this.messages)}; closed: ${JSON.stringify(this.closed)}`,
          ),
        );
      }, timeoutMs);
      if (check()) return;
      const again = () => {
        if (!check()) this.waiters.push(again);
      };
      this.waiters.push(again);
    });
  }

  audioIndexes(): number[] {
    return this.audio.map((a) => a.header.i);
  }

  /** Resolve once the connection has been quiet for `ms` (nothing new arrived). */
  async settle(ms = 120): Promise<void> {
    for (;;) {
      const before = this.messages.length + this.audio.length;
      await new Promise((resolve) => setTimeout(resolve, ms));
      if (this.messages.length + this.audio.length === before) return;
    }
  }
}
