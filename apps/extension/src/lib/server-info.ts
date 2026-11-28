import { PROTOCOL_CLOSE, type Device } from "@reedr/core";
import { ServerConnection, type SocketLike } from "../offscreen/connection.ts";

export interface ServerInfo {
  engine: string;
  voices: string[];
  devices: Device[];
  llm: boolean;
  exact?: Partial<Record<Device, boolean | null>>;
}

export type ServerInfoResult =
  | { ok: true; info: ServerInfo }
  | { ok: false; reason: "bad-token" | "unreachable" | "timeout"; message: string };

/** Opens a short-lived connection just to learn what the server offers (voices, devices, AI cleanup). */
export function fetchServerInfo(
  url: string,
  token: string,
  createSocket: (url: string) => SocketLike = (u) => new WebSocket(u) as unknown as SocketLike,
  timeoutMs = 8000,
): Promise<ServerInfoResult> {
  return new Promise((resolve) => {
    let connection: ServerConnection | null = null;
    const finish = (result: ServerInfoResult) => {
      clearTimeout(timer);
      const done = connection;
      connection = null;
      done?.close();
      resolve(result);
    };
    const timer = setTimeout(
      () => finish({ ok: false, reason: "timeout", message: "The server did not answer in time." }),
      timeoutMs,
    );
    connection = new ServerConnection(createSocket, {
      onConnected: ({ engine, voices, devices, llm, exact }) =>
        finish({ ok: true, info: { engine, voices, devices, llm, ...(exact ? { exact } : {}) } }),
      onDisconnected: (code) =>
        finish(
          code === PROTOCOL_CLOSE.badToken
            ? { ok: false, reason: "bad-token", message: "The server rejected the token." }
            : { ok: false, reason: "unreachable", message: "Could not reach the server." },
        ),
      onAudio: () => undefined,
      onMessage: () => undefined,
    });
    connection.connect(url, token);
  });
}
