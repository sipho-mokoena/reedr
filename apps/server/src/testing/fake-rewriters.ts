import {
  NoRecordingError,
  ReplayRewriter,
  RecordingStore,
  type RewriteOutput,
  type RewriteRequest,
  type Rewriter,
} from "../llm/cache.ts";

/** Records which windows were asked about, so tests can check windowing, prefetching and reuse. */
export class LoggingRewriter implements Rewriter {
  readonly requests: number[][] = [];
  constructor(private readonly inner: Rewriter) {}
  available() {
    return this.inner.available();
  }
  rewrite(request: RewriteRequest, signal: AbortSignal): Promise<RewriteOutput> {
    this.requests.push(request.items.map((item) => item.i));
    return this.inner.rewrite(request, signal);
  }
}

export const unavailableRewriter: Rewriter = {
  available: async () => false,
  rewrite: async () => {
    throw new Error("unavailable");
  },
};

export const failingRewriter: Rewriter = {
  available: async () => true,
  rewrite: async () => {
    throw new Error("claude exploded");
  },
};

/** Never answers until it is aborted (the timeout or a cancel). */
export const hangingRewriter: Rewriter = {
  available: async () => true,
  rewrite: (_request, signal) =>
    new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }),
    ),
};

/** `REEDR_LLM` for the test harness: off | fail | hang | replay:<dir>. */
export function testRewriter(mode: string): Rewriter {
  if (mode === "off") return unavailableRewriter;
  if (mode === "fail") return failingRewriter;
  if (mode === "hang") return hangingRewriter;
  if (mode.startsWith("replay:"))
    return new ReplayRewriter(new RecordingStore(mode.slice("replay:".length)));
  throw new NoRecordingError(mode);
}
