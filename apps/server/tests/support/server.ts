import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = fileURLToPath(new URL("../..", import.meta.url));

export interface FakeBackendOptions {
  devices?: ("cpu" | "gpu")[];
  delayMs?: number;
  /** Texts for which the fake worker fails. */
  failOn?: string[];
  /** Texts that kill the fake worker like a crashed process. */
  crashOn?: string[];
  exact?: { cpu?: boolean; gpu?: boolean };
}

export interface LlmOptions {
  /** off: no `claude`; replay: answer only from recordings in `dir`; fail: always errors; hang: never answers. */
  mode: "off" | "replay" | "fail" | "hang";
  dir?: string;
  timeoutMs?: number;
}

export interface ServerOptions {
  llm?: LlmOptions;
  fake?: FakeBackendOptions;
  lookahead?: number;
  idleUnloadMs?: number;
  cacheIncludeDevice?: boolean;
  cacheEnabled?: boolean;
  /** Reuse a config directory (token + cache) across restarts. */
  configDir?: string;
}

export interface RunningServer {
  url: string;
  httpUrl: string;
  token: string;
  configDir: string;
  /** What the fake workers were asked to do, in order. */
  calls(): Promise<WorkerCall[]>;
  /** The windows the AI cleanup asked its rewriter about, in order (indices of each window's items). */
  llmRequests(): Promise<number[][]>;
  /** Which devices currently have a loaded worker, and the peak concurrency per device. */
  state(): Promise<{ loaded: string[]; maxConcurrent: Record<string, number> }>;
  /** Stop the process. Keeps the config directory when `keepConfig` is set, so a restart can reuse it. */
  stop(options?: { keepConfig?: boolean }): Promise<void>;
}

export interface WorkerCall {
  device: string;
  text: string;
  voice: string;
  seed: number;
  outcome: "ok" | "cancelled" | "error";
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const ownsDir = !options.configDir;
  const configDir = options.configDir ?? mkdtempSync(join(tmpdir(), "reedr-test-"));
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    REEDR_CONFIG_DIR: configDir,
    REEDR_PORT: "0",
    REEDR_WORKER: "fake",
    REEDR_FAKE: JSON.stringify(options.fake ?? {}),
  };
  if (options.lookahead !== undefined) env.REEDR_LOOKAHEAD = String(options.lookahead);
  if (options.idleUnloadMs !== undefined) env.REEDR_IDLE_UNLOAD_MS = String(options.idleUnloadMs);
  if (options.cacheIncludeDevice) env.REEDR_CACHE_INCLUDE_DEVICE = "1";
  if (options.cacheEnabled === false) env.REEDR_CACHE = "off";
  if (options.llm) {
    env.REEDR_LLM = options.llm.mode === "replay" ? `replay:${options.llm.dir}` : options.llm.mode;
    if (options.llm.timeoutMs) env.REEDR_LLM_TIMEOUT_MS = String(options.llm.timeoutMs);
  }

  const child: ChildProcess = spawn("bun", ["src/main.ts"], {
    cwd: serverRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr?.on("data", (chunk) => (stderr += String(chunk)));

  const port = await new Promise<number>((resolve, reject) => {
    let out = "";
    const timer = setTimeout(
      () => reject(new Error(`server did not start in time. stderr: ${stderr}`)),
      15_000,
    );
    child.stdout?.on("data", (chunk) => {
      out += String(chunk);
      const match = out.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited with ${code}. stderr: ${stderr}`));
    });
  });

  const config = JSON.parse(readFileSync(join(configDir, "config.json"), "utf8")) as {
    token: string;
  };
  const httpUrl = `http://127.0.0.1:${port}`;
  const getJson = async (path: string) => (await fetch(`${httpUrl}${path}`)).json();
  return {
    url: `ws://127.0.0.1:${port}/ws`,
    httpUrl,
    token: config.token,
    configDir,
    calls: async () => (await getJson("/__test/calls")) as WorkerCall[],
    state: async () => (await getJson("/__test/state")) as never,
    llmRequests: async () => (await getJson("/__test/llm")) as number[][],
    async stop(stopOptions) {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
      if (ownsDir && !stopOptions?.keepConfig) rmSync(configDir, { recursive: true, force: true });
    },
  };
}
