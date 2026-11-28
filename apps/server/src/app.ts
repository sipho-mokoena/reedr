import { Elysia } from "elysia";
import type { ServerConfig } from "./config.ts";
import { DevicePool } from "./device-pool.ts";
import type { BackendProbe, TtsBackend } from "./ports.ts";
import { Session } from "./session.ts";

export interface AppDeps {
  config: ServerConfig;
  backend: TtsBackend;
  probe: BackendProbe;
  /** Extra routes for the test harness. */
  extend?: (app: Elysia, pool: DevicePool) => Elysia;
}

export function createApp(deps: AppDeps) {
  const { config, probe } = deps;
  const pool = new DevicePool(deps.backend, config.idleUnloadMs);
  const sessions = new WeakMap<object, Session>();

  const app = new Elysia()
    .get("/health", () => ({ ok: true, engine: probe.engine, devices: probe.devices }))
    .ws("/ws", {
      open(ws) {
        sessions.set(
          ws.raw,
          new Session({
            config,
            probe,
            pool,
            transport: {
              send: (message) => void ws.send(JSON.stringify(message)),
              sendBinary: (data) => void ws.send(data),
              close: (code, reason) => ws.close(code, reason),
            },
          }),
        );
      },
      message(ws, message) {
        const session = sessions.get(ws.raw);
        // Elysia parses JSON text frames for us; the protocol validator wants the raw text.
        session?.onMessage(typeof message === "string" ? message : JSON.stringify(message));
      },
      close(ws) {
        sessions.get(ws.raw)?.onClose();
        sessions.delete(ws.raw);
      },
    });
  return { app: deps.extend ? deps.extend(app as never, pool) : app, pool };
}
