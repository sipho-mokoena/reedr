import { describe, expect, test } from "vite-plus/test";
import type { ClientMessage, ServerMessage } from "@reedr/core";
import { Backoff, ServerConnection, type SocketLike } from "../src/offscreen/connection.ts";

class FakeSocket implements SocketLike {
  binaryType: "arraybuffer" | "blob" = "blob";
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  // test helpers
  open() {
    this.onopen?.();
  }
  receive(message: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  receiveBinary(bytes: number[]) {
    this.onmessage?.({ data: new Uint8Array(bytes).buffer });
  }
  drop(code = 1006) {
    this.onclose?.({ code });
  }
}

const ready: ServerMessage = {
  type: "ready",
  engine: "e",
  voices: ["Diana"],
  devices: ["cpu", "gpu"],
  llm: false,
};

function setup() {
  const sockets: FakeSocket[] = [];
  const seen: string[] = [];
  const audio: { header: ServerMessage; bytes: number[] }[] = [];
  const connection = new ServerConnection(
    (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    {
      onConnected: (message) => seen.push(`connected:${message.devices.join("+")}`),
      onDisconnected: (code) => seen.push(`disconnected:${code}`),
      onAudio: (header, wav) => audio.push({ header, bytes: [...wav] }),
      onMessage: (message) => seen.push(`message:${message.type}`),
    },
  );
  return { connection, sockets, seen, audio };
}

describe("ServerConnection", () => {
  test("hello is the first message, sent as soon as the socket opens", () => {
    const { connection, sockets } = setup();
    connection.connect("ws://x/ws", "tok");
    expect(sockets[0]!.url).toBe("ws://x/ws");
    expect(sockets[0]!.binaryType).toBe("arraybuffer");
    expect(sockets[0]!.sent).toEqual([]);
    sockets[0]!.open();
    expect(JSON.parse(sockets[0]!.sent[0]!)).toEqual({
      type: "hello",
      token: "tok",
      client: expect.stringMatching(/^reedr-extension\//),
    });
  });

  test("it counts as connected only once the server says ready", () => {
    const { connection, sockets, seen } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    expect(seen).toEqual([]);
    sockets[0]!.receive(ready);
    expect(seen).toEqual(["connected:cpu+gpu"]);
    expect(connection.isOpen).toBe(true);
  });

  test("an audio header and the binary frame after it arrive together", () => {
    const { connection, sockets, audio } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    sockets[0]!.receive(ready);
    sockets[0]!.receive({ type: "audio", job: "j", i: 2, part: 0, last: true, ms: 500 });
    sockets[0]!.receiveBinary([1, 2, 3]);
    expect(audio).toEqual([
      { header: { type: "audio", job: "j", i: 2, part: 0, last: true, ms: 500 }, bytes: [1, 2, 3] },
    ]);
  });

  test("a binary frame with no header before it is dropped", () => {
    const { connection, sockets, audio } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    sockets[0]!.receive(ready);
    sockets[0]!.receiveBinary([9]);
    expect(audio).toEqual([]);
  });

  test("other server messages are passed on", () => {
    const { connection, sockets, seen } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    sockets[0]!.receive(ready);
    sockets[0]!.receive({ type: "skip", job: "j", i: 1 });
    sockets[0]!.receive({ type: "notice", job: "j", message: "m" });
    expect(seen).toEqual(["connected:cpu+gpu", "message:skip", "message:notice"]);
  });

  test("garbage from the server is ignored, not fatal", () => {
    const { connection, sockets, seen } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    sockets[0]!.onmessage?.({ data: "{nope" });
    sockets[0]!.onmessage?.({ data: JSON.stringify({ type: "mystery" }) });
    expect(seen).toEqual([]);
  });

  test("sends client messages as JSON, and drops them when not connected", () => {
    const { connection, sockets } = setup();
    const played: ClientMessage = { type: "played", job: "j", i: 1 };
    expect(connection.send(played)).toBe(false);
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    expect(connection.send(played)).toBe(false); // hello not answered yet
    sockets[0]!.receive(ready);
    expect(connection.send(played)).toBe(true);
    expect(JSON.parse(sockets[0]!.sent.at(-1)!)).toEqual(played);
  });

  test("a closed socket reports its close code", () => {
    const { connection, sockets, seen } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.open();
    sockets[0]!.receive(ready);
    sockets[0]!.drop(4401);
    expect(seen).toEqual(["connected:cpu+gpu", "disconnected:4401"]);
    expect(connection.isOpen).toBe(false);
  });

  test("connecting again replaces the old socket and reports only the new one's events", () => {
    const { connection, sockets, seen } = setup();
    connection.connect("ws://x/ws", "tok");
    connection.connect("ws://x/ws", "tok");
    expect(sockets[0]!.closed).toBe(true);
    sockets[0]!.drop(1000); // the old one closing late must not look like a disconnect
    expect(seen).toEqual([]);
    sockets[1]!.open();
    sockets[1]!.receive(ready);
    expect(seen).toEqual(["connected:cpu+gpu"]);
  });

  test("a socket that fails before opening is reported as a disconnect", () => {
    const { connection, sockets, seen } = setup();
    connection.connect("ws://x/ws", "tok");
    sockets[0]!.drop(1006);
    expect(seen).toEqual(["disconnected:1006"]);
  });
});

describe("Backoff", () => {
  test("starts immediate, then grows to a ceiling, and resets", () => {
    const backoff = new Backoff();
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(() => backoff.next())).toEqual([
      0, 500, 1000, 2000, 4000, 8000, 15000, 15000,
    ]);
    backoff.reset();
    expect(backoff.next()).toBe(0);
  });
});
