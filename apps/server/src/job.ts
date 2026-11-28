import { splitIntoParts, type ServerMessage, type SentenceInput } from "@reedr/core";
import type { Decision, SentenceSource } from "./llm/preprocessor.ts";

export interface SynthesizedPart {
  wav: Uint8Array;
  ms: number;
}

export interface JobHost {
  /** Turns one part's text into audio. Rejects (any error) when `signal` aborts. */
  synthesize(text: string, signal: AbortSignal): Promise<SynthesizedPart>;
  send(message: ServerMessage): void;
  sendBinary(data: Uint8Array): void;
}

export interface JobOptions {
  from: number;
  lookahead: number;
  /** Sentences of the job. Those before `from` are context for the AI cleanup's windows and are not spoken. */
  sentences: SentenceInput[];
  /** The optional AI cleanup. Given the job's sentences, returns how to decide what each one becomes. */
  preprocess?: (source: SentenceSource, jobSignal: AbortSignal) => (i: number) => Promise<Decision>;
}

/** Longest piece of speech sent to the worker as one part. */
const MAX_PART_CHARS = 300;

/**
 * One reading of one frozen document. It generates sentences in order, never more than `lookahead`
 * sentences ahead of the last one the client reported as played, and sends them as they finish.
 *
 * Sequence, not timing, is the contract: audio for sentence i is always sent before audio for i+1,
 * and a seek drops everything in flight.
 */
export class Job {
  private readonly parts = new Map<number, string[]>();
  private order: number[] = [];
  /** Sentences that are done or in flight and so count against the lookahead. */
  private readonly sent = new Set<number>();
  private from: number;
  private played: number;
  private epoch = 0;
  private controller = new AbortController();
  private pumping = false;
  private cancelled = false;
  private readonly lifetime = new AbortController();
  private prepare: ((i: number) => Promise<Decision>) | null = null;

  constructor(
    readonly id: string,
    private readonly host: JobHost,
    private readonly options: JobOptions,
  ) {
    this.from = options.from;
    this.played = options.from - 1;
    this.add(options.sentences);
    this.prepare =
      options.preprocess?.({ text: (i) => this.parts.get(i)?.join(" ") }, this.lifetime.signal) ??
      null;
  }

  private add(sentences: SentenceInput[]): void {
    const known = new Set(this.parts.keys()); // a repeat of a sentence we already have is ignored
    for (const { i, text } of sentences) {
      if (known.has(i)) continue;
      const parts = this.parts.get(i);
      if (parts) parts.push(text);
      else this.parts.set(i, [text]);
    }
    this.order = [...this.parts.keys()].sort((a, b) => a - b);
  }

  start(): void {
    void this.pump();
  }

  append(sentences: SentenceInput[]): void {
    if (this.cancelled) return;
    this.add(sentences);
    void this.pump();
  }

  markPlayed(i: number): void {
    if (this.cancelled) return;
    this.played = Math.max(this.played, i);
    void this.pump();
  }

  seek(i: number): void {
    if (this.cancelled) return;
    if (!this.parts.has(i)) {
      this.host.send({ type: "error", job: this.id, i, message: `no sentence ${i} in this job` });
      return;
    }
    this.epoch++;
    this.controller.abort();
    this.from = i;
    this.played = i - 1;
    for (const index of this.sent) if (index >= i) this.sent.delete(index);
    void this.pump();
  }

  cancel(): void {
    this.cancelled = true;
    this.controller.abort();
    this.lifetime.abort();
  }

  private next(): number | undefined {
    let ahead = 0;
    for (const index of this.sent) if (index > this.played) ahead++;
    if (ahead >= this.options.lookahead) return undefined;
    return this.order.find((i) => i >= this.from && !this.sent.has(i));
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        const i = this.cancelled ? undefined : this.next();
        if (i === undefined) return;
        this.sent.add(i);
        await this.speakSentence(i);
      }
    } finally {
      this.pumping = false;
    }
  }

  private async speakSentence(i: number): Promise<void> {
    const epoch = this.epoch;
    this.controller = new AbortController();
    const { signal } = this.controller;
    let parts = this.parts.get(i) ?? [];
    if (this.prepare) {
      try {
        const decision = await abortable(this.prepare(i), signal);
        if (signal.aborted || epoch !== this.epoch || this.cancelled) return;
        if ("skip" in decision) {
          this.host.send({ type: "skip", job: this.id, i });
          return;
        }
        parts = splitIntoParts(decision.text, MAX_PART_CHARS);
      } catch {
        return; // aborted by a seek or a cancel
      }
    }
    for (const [part, text] of parts.entries()) {
      try {
        const audio = await this.host.synthesize(text, signal);
        if (signal.aborted || epoch !== this.epoch || this.cancelled) return;
        this.host.send({
          type: "audio",
          job: this.id,
          i,
          part,
          last: part === parts.length - 1,
          ms: audio.ms,
        });
        this.host.sendBinary(audio.wav);
      } catch (error) {
        if (signal.aborted || epoch !== this.epoch || this.cancelled) return;
        this.host.send({ type: "error", job: this.id, i, message: (error as Error).message });
        return;
      }
    }
  }
}

/** Settles with `promise`, or rejects as soon as `signal` aborts (the promise itself keeps running). */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("aborted"));
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    promise.then(resolve, reject);
  });
}
