import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import {
  LLM_MODEL,
  normalizeOutput,
  type RewriteOutput,
  type RewriteRequest,
  type Rewriter,
} from "./cache.ts";

/** Everything the model is told. Changing it means bumping PROMPT_VERSION in cache.ts. */
export const SYSTEM_PROMPT = `You prepare text from a web page to be read aloud to a listener who cannot see the screen.
Input is a JSON array of numbered items: {"i": number, "text": string, "kind"?: "code" | "table"}.
Reply with a JSON object that maps each item number, as a string, to the text to speak for that item.

- Stay faithful: keep every fact, number, name and conclusion. Do not summarise, merge, reorder or add anything. Every item keeps its own number.
- Write numbers, symbols, abbreviations and units the way they are spoken.
- Page furniture that is not content (share buttons, "click here", subscribe or cookie prompts, ads, navigation, bare reference markers) maps to an empty string.
- Items with a "kind" hold the raw content of a code block or a table. Give ONE short spoken line saying what it is and, if it is obvious, what it does (for example: "A short code snippet that turns the lamp on."). Consecutive items with the same text are one block: put the line on the first and an empty string on the others.
- Values must be plain strings with no surrounding quotation marks.`;

const SCHEMA = { type: "object", additionalProperties: { type: "string" } };

export interface ClaudeOptions {
  command?: string;
  model?: string;
}

/**
 * Runs `claude -p` locked down: no tools, no MCP, no slash commands, no session saved, run from a neutral
 * folder so no project instructions are picked up (the flags paseo-tts uses), plus `--json-schema` so the
 * answer is a validated JSON object.
 */
export class ClaudeRewriter implements Rewriter {
  private readonly command: string;
  private readonly model: string;
  private availability: Promise<boolean> | null = null;

  constructor(options: ClaudeOptions = {}) {
    this.command = options.command ?? process.env.REEDR_CLAUDE ?? "claude";
    this.model = options.model ?? LLM_MODEL;
  }

  available(): Promise<boolean> {
    this.availability ??= new Promise<boolean>((resolve) => {
      const child = spawn(this.command, ["--version"], { cwd: tmpdir(), stdio: "ignore" });
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve(false);
      }, 5000);
      child.on("error", () => {
        clearTimeout(timer);
        resolve(false);
      });
      child.on("exit", (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });
    });
    return this.availability;
  }

  rewrite(request: RewriteRequest, signal: AbortSignal): Promise<RewriteOutput> {
    return new Promise((resolve, reject) => {
      const child = spawn(
        this.command,
        [
          "-p",
          "--model",
          this.model,
          "--no-session-persistence",
          "--tools",
          "",
          "--disable-slash-commands",
          "--strict-mcp-config",
          "--output-format",
          "json",
          "--json-schema",
          JSON.stringify(SCHEMA),
          "--system-prompt",
          SYSTEM_PROMPT,
        ],
        { cwd: tmpdir(), stdio: ["pipe", "pipe", "pipe"] },
      );
      let stdout = "";
      let stderr = "";
      const onAbort = () => {
        child.kill("SIGKILL");
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      };
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
      child.stdout.on("data", (chunk) => (stdout += String(chunk)));
      child.stderr.on("data", (chunk) => (stderr += String(chunk)));
      child.on("error", reject);
      child.on("close", (code) => {
        signal.removeEventListener("abort", onAbort);
        if (code !== 0)
          return reject(new Error(`claude exited with ${code}: ${stderr.trim().slice(0, 200)}`));
        try {
          const envelope = JSON.parse(stdout) as {
            is_error?: boolean;
            structured_output?: unknown;
            result?: unknown;
          };
          if (envelope.is_error) throw new Error("claude reported an error");
          resolve(
            normalizeOutput(envelope.structured_output ?? JSON.parse(String(envelope.result))),
          );
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
      child.stdin.on("error", () => undefined);
      child.stdin.end(JSON.stringify(request.items));
    });
  }
}
