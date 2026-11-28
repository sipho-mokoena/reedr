import { windowOf, type BlockInput } from "@reedr/core";
import type { RewriteItem, RewriteOutput, Rewriter } from "./cache.ts";

export type Decision = { skip: true } | { text: string };

/** What the preprocessor needs to know about the job's sentences (which keep growing as the client appends). */
export interface SentenceSource {
  /** The text of sentence `i` (its parts joined), or undefined if the job has no such sentence. */
  text(i: number): string | undefined;
}

export interface PreprocessorOptions {
  rewriter: Rewriter;
  timeoutMs: number;
  blocks: BlockInput[];
  /** Tells the client something went wrong (called at most once per job). */
  notify(message: string): void;
  /** Aborts when the job is cancelled. */
  signal: AbortSignal;
}

type Outcome = { ok: true; output: RewriteOutput } | { ok: false };

export const FALLBACK_NOTICE = "AI cleanup unavailable, reading the rule-based text instead.";

/**
 * The optional AI cleanup for one job. Sentences are rewritten a window at a time (fixed boundaries from
 * the document start); a window is fetched when first needed, the next one is fetched ahead, and a window is
 * asked about once per job, so a seek reuses it. If the model is unavailable, fails or is too slow, the
 * sentences go through as the rule-based text and the client is told, once. Fallback is never recorded.
 */
export class Preprocessor {
  private readonly windows = new Map<number, Promise<Outcome>>();
  private notified = false;
  private readonly blockOf = new Map<
    number,
    { kind: "code" | "table"; text: string; first: number }
  >();

  constructor(
    private readonly source: SentenceSource,
    private readonly options: PreprocessorOptions,
  ) {
    for (const block of options.blocks) {
      const first = block.sentences[0]?.i;
      if (first === undefined) continue;
      for (const sentence of block.sentences)
        this.blockOf.set(sentence.i, { kind: block.kind, text: sentence.text, first });
    }
  }

  async prepare(i: number): Promise<Decision> {
    const original = this.source.text(i) ?? "";
    const { index } = windowOf(i);
    const outcome = await this.window(index);
    void this.window(index + 1); // ahead of need
    if (!outcome.ok) return { text: original };
    const rewritten = outcome.output[String(i)];
    if (rewritten === undefined) return { text: original };
    // A block is spoken once, on its first sentence; the others in it are skipped.
    const block = this.blockOf.get(i);
    if (block && block.first !== i) return { skip: true };
    return rewritten === "" ? { skip: true } : { text: rewritten };
  }

  private window(index: number): Promise<Outcome> {
    let pending = this.windows.get(index);
    if (!pending) {
      pending = this.ask(index);
      this.windows.set(index, pending);
    }
    return pending;
  }

  private itemsOf(index: number): RewriteItem[] {
    const first = index === 0 ? 0 : 5 + (index - 1) * 40;
    const last = index === 0 ? 4 : first + 39;
    const items: RewriteItem[] = [];
    for (let i = first; i <= last; i++) {
      const text = this.source.text(i);
      if (text === undefined) continue;
      const block = this.blockOf.get(i);
      items.push(block ? { i, text: block.text, kind: block.kind } : { i, text });
    }
    return items;
  }

  private async ask(index: number): Promise<Outcome> {
    const items = this.itemsOf(index);
    if (items.length === 0) return { ok: true, output: {} };
    try {
      const signal = AbortSignal.any([
        this.options.signal,
        AbortSignal.timeout(this.options.timeoutMs),
      ]);
      const output = await this.options.rewriter.rewrite({ items }, signal);
      return { ok: true, output };
    } catch {
      if (!this.options.signal.aborted && !this.notified) {
        this.notified = true;
        this.options.notify(FALLBACK_NOTICE);
      }
      return { ok: false };
    }
  }
}
