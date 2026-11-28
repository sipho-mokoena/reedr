import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface ServerConfig {
  /** Never anything but loopback: remote access goes through `tailscale serve`. */
  host: "127.0.0.1";
  port: number;
  token: string;
  /** Sentences generated ahead of the last `played`. */
  lookahead: number;
  idleUnloadMs: number;
  cacheDir: string;
  /** Off only for benchmarking and determinism checks: every request is then generated. */
  cacheEnabled: boolean;
  /** When true the audio cache key includes the device, so CPU and GPU never share entries. */
  cacheIncludeDevice: boolean;
  configDir: string;
  /** How long one window may take at the language model before reading falls back to the rule-based text. */
  llmTimeoutMs: number;
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

interface StoredConfig {
  token: string;
  port?: number;
  lookahead?: number;
  idleUnloadMs?: number;
  cacheIncludeDevice?: boolean;
}

/** Reads `<configDir>/config.json`, creating it (with a fresh random token) on first run. */
export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const configDir = env.REEDR_CONFIG_DIR ?? join(repoRoot, ".reedr");
  const file = join(configDir, "config.json");
  mkdirSync(configDir, { recursive: true });
  let stored: StoredConfig;
  if (existsSync(file)) {
    stored = JSON.parse(readFileSync(file, "utf8")) as StoredConfig;
  } else {
    stored = { token: randomBytes(24).toString("hex") };
    writeFileSync(file, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
  }
  const number = (value: string | undefined, fallback: number) =>
    value === undefined ? fallback : Number(value);
  return {
    host: "127.0.0.1",
    port: number(env.REEDR_PORT, stored.port ?? 18026),
    token: stored.token,
    lookahead: number(env.REEDR_LOOKAHEAD, stored.lookahead ?? 4),
    idleUnloadMs: number(env.REEDR_IDLE_UNLOAD_MS, stored.idleUnloadMs ?? 10 * 60_000),
    cacheDir: join(configDir, "cache"),
    cacheEnabled: env.REEDR_CACHE !== "off",
    cacheIncludeDevice:
      env.REEDR_CACHE_INCLUDE_DEVICE === "1" || (stored.cacheIncludeDevice ?? false),
    configDir,
    llmTimeoutMs: number(env.REEDR_LLM_TIMEOUT_MS, 25_000),
  };
}
