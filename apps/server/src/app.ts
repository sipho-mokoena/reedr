import { Elysia } from "elysia";
import type { ServerConfig } from "./config.ts";
import { DevicePool } from "./device-pool.ts";
import type { BackendProbe, TtsBackend } from "./ports.ts";
import { AudioCache } from "./audio-cache.ts";
import type { Rewriter } from "./llm/cache.ts";
import { Session } from "./session.ts";
import { Synthesizer } from "./synthesizer.ts";

export interface AppDeps {
  config: ServerConfig;
  backend: TtsBackend;
  probe: BackendProbe;
  /** The AI cleanup's language model, and whether it can be used. */
  llm: { rewriter: Rewriter; available: boolean; timeoutMs: number };
  /** Test-only introspection, served under /__test. Never set in production. */
  debug?: { calls(): unknown; state(pool: DevicePool): unknown; llm(): unknown };
}

export function createApp(deps: AppDeps) {
  const { config, probe } = deps;
  const pool = new DevicePool(deps.backend, config.idleUnloadMs);
  const synthesizer = new Synthesizer(probe, pool, new AudioCache(config.cacheDir), {
    cacheIncludeDevice: config.cacheIncludeDevice,
    cacheEnabled: config.cacheEnabled,
  });
  const sessions = new WeakMap<object, Session>();

  const app = new Elysia()
    .get("/health", () => ({ ok: true, engine: probe.engine, devices: probe.devices }))
    .get("/__test/calls", ({ status }) =>
      deps.debug ? deps.debug.calls() : status(404, "not found"),
    )
    .get("/__test/llm", ({ status }) => (deps.debug ? deps.debug.llm() : status(404, "not found")))
    .get("/__test/state", ({ status }) =>
      deps.debug ? deps.debug.state(pool) : status(404, "not found"),
    )
    .ws("/ws", {
      open(ws) {
        sessions.set(
          ws.raw,
          new Session({
            config,
            probe,
            pool,
            synthesizer,
            llm: deps.llm,
            transport: {
              send: (message) => void ws.send(JSON.stringify(message)),
              sendBinary: (data) => void ws.raw.send(data),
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
  return { app, pool };
}
