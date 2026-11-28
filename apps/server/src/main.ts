import { join } from "node:path";
import { loadConfig } from "./config.ts";
import { createApp, type AppDeps } from "./app.ts";
import type { TtsBackend } from "./ports.ts";

async function chooseBackend(): Promise<{ backend: TtsBackend; debug?: AppDeps["debug"] }> {
  if (process.env.REEDR_WORKER === "fake") {
    const { FakeBackend } = await import("./testing/fake-backend.ts");
    const fake = new FakeBackend(JSON.parse(process.env.REEDR_FAKE ?? "{}"));
    return {
      backend: fake,
      debug: {
        calls: () => fake.calls,
        state: (pool) => ({ loaded: pool.loaded(), maxConcurrent: fake.maxConcurrent }),
      },
    };
  }
  const { PythonBackend } = await import("./python-backend.ts");
  const cwd = join(import.meta.dir, "../../../workers/kitten");
  return {
    backend: new PythonBackend({
      cwd,
      python: process.env.REEDR_PYTHON ?? join(cwd, ".venv/bin/python"),
    }),
  };
}

const config = loadConfig();
const { backend, debug } = await chooseBackend();
const probe = await backend.probe();
const { app, pool } = createApp({ config, backend, probe, debug });
app.listen({ hostname: config.host, port: config.port });
console.log(`reedr server listening on ${config.host}:${app.server?.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void pool.close().finally(() => process.exit(0));
  });
}
