import { loadConfig } from "./config.ts";
import { createApp } from "./app.ts";
import type { TtsBackend } from "./ports.ts";

async function chooseBackend(): Promise<TtsBackend> {
  if (process.env.REEDR_WORKER === "fake") {
    const { FakeBackend } = await import("./testing/fake-backend.ts");
    return testBackend(new FakeBackend(JSON.parse(process.env.REEDR_FAKE ?? "{}")));
  }
  throw new Error("the Python backend is not wired yet");
}

let fake: import("./testing/fake-backend.ts").FakeBackend | undefined;
function testBackend(backend: import("./testing/fake-backend.ts").FakeBackend): TtsBackend {
  fake = backend;
  return backend;
}

const config = loadConfig();
const backend = await chooseBackend();
const probe = await backend.probe();
const { app, pool } = createApp({
  config,
  backend,
  probe,
  extend: fake
    ? (app) =>
        app
          .get("/__test/calls", () => fake!.calls)
          .get("/__test/state", () => ({ loaded: pool.loaded(), maxConcurrent: fake!.maxConcurrent }))
    : undefined,
});
app.listen({ hostname: config.host, port: config.port });
console.log(`reedr server listening on ${config.host}:${app.server?.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void pool.close().finally(() => process.exit(0));
  });
}
