import type { ServerMessage, SentenceInput } from "@reedr/core";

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
  sentences: SentenceInput[];
}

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

  constructor(
    readonly id: string,
    private readonly host: JobHost,
    private readonly options: JobOptions,
  ) {
    this.from = options.from;
    this.played = options.from - 1;
    this.add(options.sentences);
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
    const parts = this.parts.get(i) ?? [];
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
