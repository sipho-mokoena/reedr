# ADR 0004: Elysia runs on Bun; server tests drive a Bun process over a real WebSocket

Status: accepted

## Context

Elysia's WebSocket support is Bun's. `vp test` runs Vitest on Node, which cannot host `Bun.serve`.

## Decision

- The server runs with `bun src/main.ts`. Packages shared with it (`@reedr/core`) are plain TypeScript
  consumed from source (`exports: ./src/index.ts`), so Bun and Vite both read them without a build step.
- Server tests are ordinary Vitest tests (so `vp test` runs them) that **spawn the real server under Bun**
  with `REEDR_WORKER=fake` and talk to it with Node's `WebSocket`. Nothing about Elysia, the handshake,
  binary framing or close codes is mocked. The Python worker is faked at one seam, the `TtsBackend`
  interface (`src/ports.ts`); `src/testing/fake-backend.ts` records calls so tests can assert lookahead,
  cancellation, caching and per-device concurrency.
- `/__test/*` introspection routes exist only when the fake backend is selected.
- `tests/real-stack.test.ts` runs the real Python worker on the real model; it only runs with
  `REEDR_REAL=1` (needs the model and a GPU).
- Elysia's `ws.send(Uint8Array)` JSON-serialises typed arrays; binary frames are sent with `ws.raw.send`.
