import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sha256Hex } from "@reedr/core";

/** Bump when the prompt or the output contract changes, so old recordings are not replayed for a new prompt. */
export const PROMPT_VERSION = "1";
export const LLM_MODEL = "haiku";

export interface RewriteItem {
  i: number;
  text: string;
  /** A code or table block: `text` is its raw content, to be described in one short spoken line. */
  kind?: "code" | "table";
}

/** One window of the document. */
export interface RewriteRequest {
  items: RewriteItem[];
}

/** Sentence index (as a string) to what should be spoken; an empty string means "skip this sentence". */
export type RewriteOutput = Record<string, string>;

/** The seam to the language model. The real one runs `claude -p`; tests use recordings and never a live call. */
export interface Rewriter {
  available(): Promise<boolean>;
  rewrite(request: RewriteRequest, signal: AbortSignal): Promise<RewriteOutput>;
}

export class NoRecordingError extends Error {
  constructor(key: string) {
    super(`no recorded response for ${key.slice(0, 12)}…`);
    this.name = "NoRecordingError";
  }
}

/** The key of a window: its sentences (and block kinds), the prompt version and the model. */
export function llmCacheKey(
  request: RewriteRequest,
  options: { promptVersion?: string; model?: string } = {},
): string {
  const items = request.items.map(({ i, text, kind }) => (kind ? { i, text, kind } : { i, text }));
  return sha256Hex(
    JSON.stringify([
      "reedr-llm",
      options.promptVersion ?? PROMPT_VERSION,
      options.model ?? LLM_MODEL,
      items,
    ]),
  );
}

export interface Recording {
  promptVersion?: string;
  model?: string;
  items: RewriteItem[];
  output: RewriteOutput;
}

/** Recordings on disk, one JSON file per window, named by key. */
export class RecordingStore {
  constructor(private readonly dir: string) {}

  private file(key: string) {
    return join(this.dir, `${key}.json`);
  }

  async get(key: string): Promise<Recording | null> {
    try {
      return JSON.parse(await readFile(this.file(key), "utf8")) as Recording;
    } catch {
      return null;
    }
  }

  putSync(key: string, recording: Recording): void {
    mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file(key)}.${process.pid}.tmp`;
    writeFileSync(
      tmp,
      `${JSON.stringify({ promptVersion: PROMPT_VERSION, model: LLM_MODEL, ...recording }, null, 2)}\n`,
    );
    renameSync(tmp, this.file(key));
  }

  getSync(key: string): Recording | null {
    try {
      return JSON.parse(readFileSync(this.file(key), "utf8")) as Recording;
    } catch {
      return null;
    }
  }
}

/** Records every successful answer and replays it next time. A failure is never recorded. */
export class CachingRewriter implements Rewriter {
  constructor(
    private readonly inner: Rewriter,
    private readonly store: RecordingStore,
  ) {}

  available(): Promise<boolean> {
    return this.inner.available();
  }

  async rewrite(request: RewriteRequest, signal: AbortSignal): Promise<RewriteOutput> {
    const key = llmCacheKey(request);
    const recorded = await this.store.get(key);
    if (recorded) return recorded.output;
    const output = await this.inner.rewrite(request, signal);
    this.store.putSync(key, { items: request.items, output });
    return output;
  }
}

/** Answers only from recordings. Used by the tests: a live call is impossible by construction. */
export class ReplayRewriter implements Rewriter {
  constructor(private readonly store: RecordingStore) {}

  async available(): Promise<boolean> {
    return true;
  }

  async rewrite(request: RewriteRequest, _signal?: AbortSignal): Promise<RewriteOutput> {
    const key = llmCacheKey(request);
    const recorded = await this.store.get(key);
    if (!recorded) throw new NoRecordingError(key);
    return recorded.output;
  }
}

/**
 * Cleans a model answer: keeps `"<index>": string` entries, and unwraps values the model put in literal
 * quotes (seen live: an empty string came back as the two characters `""`).
 */
export function normalizeOutput(raw: unknown): RewriteOutput {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new Error("the rewriter did not return an object");
  const out: RewriteOutput = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d+$/.test(key) || typeof value !== "string") continue;
    const quoted = value.match(/^"([\s\S]*)"$/);
    out[key] = (quoted ? (quoted[1] as string) : value).trim();
  }
  return out;
}
