# ADR 0006: optional AI cleanup ("Clean up text with AI")

Status: accepted. Off by default.

## Design

- The **rule-based cleanup always runs on the client** (`@reedr/core` `cleanSentence`). The AI step is an extra
  pass on the server, per request (`speak.preprocess`).
- **Windows** with fixed boundaries counted from the document start: 0-4 (short, so speech starts fast), then
  5-44, 45-84, ... (`windowOf`). A window is requested when its first sentence is needed, the next window is
  fetched ahead, and each window is asked about **once per job**, so a seek reuses the window it lands in.
- **Exact highlighting.** The model gets numbered sentences and returns a JSON object mapping each index to its
  spoken text (`--json-schema`). An empty string means "skip": the server sends `skip` and the client's player
  passes over that sentence without ever highlighting it. A skipped sentence still counts against the lookahead.
- **Blocks.** For code and tables the client sends the block's raw content in `speak.blocks`; the model returns
  one short spoken line for the block's first sentence and empty strings for the rest. The client highlights the
  whole block while that line is spoken.
- **Determinism after a reconnect.** `speak` with `from` inside a window also carries the earlier sentences of
  that window as context (the server does not speak them), so the window is asked the same question and
  the recorded answer is replayed.
- **Fallback.** If `claude` is missing, fails, or a window takes longer than 25 s (`REEDR_LLM_TIMEOUT_MS`), the
  rule-based text is spoken and one `notice` is sent per job ("AI cleanup unavailable, reading the rule-based
  text instead."). **Fallback output is never recorded** (tested: the cache directory stays empty).
- **Locked-down invocation** (the flags `paseo-tts/server/rewrite.ts` uses, plus a schema):
  `claude -p --model haiku --no-session-persistence --tools "" --disable-slash-commands --strict-mcp-config
  --output-format json --json-schema <schema> --system-prompt <prompt>`, run from the OS temp directory.
- **Record / replay cache** on disk (`<config>/llm-cache/<key>.json`), key = sha256(window items, prompt
  version, model). `PROMPT_VERSION` is bumped whenever the prompt changes.
- **Injectable.** The server only knows the `Rewriter` interface. Tests use `ReplayRewriter` (answers only from
  recordings, so a live call is impossible) and scripted failing/hanging rewriters.

## What the live model taught us

Recorded once with `bun apps/server/src/cli/record-llm.ts` (fixture: `apps/server/tests/fixtures/llm`). The model
spoke numbers out ("thirty-one years"), emptied "Share this story…" / "Subscribe…", and described a code block in
one line. It also sometimes wraps values in literal quotation marks (an empty string came back as `""`), so
`normalizeOutput` unwraps them (unit-tested).

## Consequences

- The page text of the window being rewritten is sent to Anthropic through the `claude` command. That is why
  the feature is opt-in. Speech itself is always generated on the user's own server.
