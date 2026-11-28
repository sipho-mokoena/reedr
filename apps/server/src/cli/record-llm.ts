/**
 * Records the live model's answer for a window into a fixtures directory, in the same format the server's
 * record/replay cache uses. Tests then replay it and never call the model.
 *
 *   bun src/cli/record-llm.ts tests/fixtures/llm/lighthouse.input.json tests/fixtures/llm
 */
import { readFileSync } from "node:fs";
import { CachingRewriter, RecordingStore, llmCacheKey, type RewriteRequest } from "../llm/cache.ts";
import { ClaudeRewriter } from "../llm/claude-rewriter.ts";

const [inputPath, outputDir] = process.argv.slice(2);
if (!inputPath || !outputDir) throw new Error("usage: record-llm.ts <input.json> <fixtures dir>");

const request = JSON.parse(readFileSync(inputPath, "utf8")) as RewriteRequest;
const rewriter = new CachingRewriter(new ClaudeRewriter(), new RecordingStore(outputDir));
const output = await rewriter.rewrite({ items: request.items }, AbortSignal.timeout(60_000));
console.log(`recorded ${llmCacheKey({ items: request.items }).slice(0, 12)}…`);
console.log(JSON.stringify(output, null, 2));
