import { describe, expect, test } from "vite-plus/test";
import type { ServerMessage } from "@reedr/core";
import type { SocketLike } from "../src/offscreen/connection.ts";
import { fetchServerInfo } from "../src/lib/server-info.ts";

class FakeSocket implements SocketLike {
  binaryType: "arraybuffer" | "blob" = "blob";
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

const ready: ServerMessage = {
  type: "ready",
  engine: "kitten-tts-2-mini@8e89ae2",
  voices: ["Diana", "Otis"],
  devices: ["cpu"],
  llm: false,
  exact: { cpu: true, gpu: null },
};

describe("fetchServerInfo", () => {
  test("connects, says hello, returns what the server reported, and hangs up", async () => {
    const socket = new FakeSocket();
    const pending = fetchServerInfo("ws://x/ws", "tok", () => socket);
    socket.onopen?.();
    expect(JSON.parse(socket.sent[0]!)).toMatchObject({ type: "hello", token: "tok" });
    socket.onmessage?.({ data: JSON.stringify(ready) });
    await expect(pending).resolves.toEqual({
      ok: true,
      info: {
        engine: "kitten-tts-2-mini@8e89ae2",
        voices: ["Diana", "Otis"],
        devices: ["cpu"],
        llm: false,
        exact: { cpu: true, gpu: null },
      },
    });
    expect(socket.closed).toBe(true);
  });

  test("a bad token is reported as such", async () => {
    const socket = new FakeSocket();
    const pending = fetchServerInfo("ws://x/ws", "nope", () => socket);
    socket.onopen?.();
    socket.onclose?.({ code: 4401 });
    await expect(pending).resolves.toEqual({
      ok: false,
      reason: "bad-token",
      message: "The server rejected the token.",
    });
  });

  test("an unreachable server is reported as such", async () => {
    const socket = new FakeSocket();
    const pending = fetchServerInfo("ws://x/ws", "tok", () => socket);
    socket.onclose?.({ code: 1006 });
    await expect(pending).resolves.toMatchObject({ ok: false, reason: "unreachable" });
  });

  test("gives up after the timeout", async () => {
    const socket = new FakeSocket();
    const result = await fetchServerInfo("ws://x/ws", "tok", () => socket, 20);
    expect(result).toMatchObject({ ok: false, reason: "timeout" });
    expect(socket.closed).toBe(true);
  });
});
