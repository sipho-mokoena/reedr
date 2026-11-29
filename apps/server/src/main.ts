import { join } from "node:path";
import { loadConfig } from "./config.ts";
import { createApp, type AppDeps } from "./app.ts";
import { CachingRewriter, RecordingStore, type Rewriter } from "./llm/cache.ts";
import { ClaudeRewriter } from "./llm/claude-rewriter.ts";
import type { TtsBackend } from "./ports.ts";

const config = loadConfig();

async function chooseBackend(): Promise<{
  backend: TtsBackend;
  debug?: Omit<NonNullable<AppDeps["debug"]>, "llm">;
}> {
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
  // A compiled binary cannot find the worker relative to itself, so the service sets REEDR_WORKER_DIR.
  const cwd = process.env.REEDR_WORKER_DIR ?? join(import.meta.dir, "../../../workers/kitten");
  return {
    backend: new PythonBackend({
      cwd,
      python: process.env.REEDR_PYTHON ?? join(cwd, ".venv/bin/python"),
    }),
  };
}

/** The AI cleanup's model: live `claude` (recorded to disk and replayed), or a scripted one under test. */
async function chooseRewriter(): Promise<{ rewriter: Rewriter; requests?: () => number[][] }> {
  const mode = process.env.REEDR_LLM;
  if (process.env.REEDR_WORKER === "fake" || mode) {
    const { LoggingRewriter, testRewriter } = await import("./testing/fake-rewriters.ts");
    const logging = new LoggingRewriter(testRewriter(mode ?? "off"));
    return { rewriter: logging, requests: () => logging.requests };
  }
  return {
    rewriter: new CachingRewriter(
      new ClaudeRewriter(),
      new RecordingStore(join(config.configDir, "llm-cache")),
    ),
  };
}

const { backend, debug } = await chooseBackend();
const { rewriter, requests } = await chooseRewriter();
const probe = await backend.probe();
const { app, pool } = createApp({
  config,
  backend,
  probe,
  llm: { rewriter, available: await rewriter.available(), timeoutMs: config.llmTimeoutMs },
  debug: debug ? { ...debug, llm: () => requests?.() ?? [] } : undefined,
});
app.listen({ hostname: config.host, port: config.port });
console.log(`reedr server listening on ${config.host}:${app.server?.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void pool.close().finally(() => process.exit(0));
  });
}
