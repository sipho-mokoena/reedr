/**
 * A small test client: streams a paragraph through a running server and prints, per sentence, its
 * audio hash and how long it took to arrive. Run it twice and the hashes must match.
 *
 *   bun src/cli/client.ts --device cpu
 *   bun src/cli/client.ts --device gpu --voice Otis --text "Some text. And more."
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseServerMessage, type ServerMessage } from "@reedr/core";

const DEFAULT_TEXT =
  "Dr. Smith went to Washington on March 3rd. He stayed for two weeks, and he saw the U.S. Capitol twice! " +
  "Was it worth the trip? He thought so. The weather, however, was cold and wet; he caught a bad cold.";

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const device = (arg("device", "auto") ?? "auto") as "auto" | "cpu" | "gpu";
const voice = arg("voice", "Diana") ?? "Diana";
const url = arg("url", "ws://127.0.0.1:18026/ws") ?? "";
const text = arg("text", DEFAULT_TEXT) ?? DEFAULT_TEXT;
const token =
  arg("token") ??
  (
    JSON.parse(readFileSync(join(import.meta.dir, "../../../../.reedr/config.json"), "utf8")) as {
      token: string;
    }
  ).token;

// A deliberately plain splitter; the real, tested segmenter lives in @reedr/core.
const sentences = (text.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [text])
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s, i) => ({ i, text: s }));

const socket = new WebSocket(url);
socket.binaryType = "arraybuffer";
let header: Extract<ServerMessage, { type: "audio" }> | null = null;
let last = performance.now();
const startedAt = last;
let done = 0;

console.log(`device=${device} voice=${voice} sentences=${sentences.length}`);
socket.onopen = () => socket.send(JSON.stringify({ type: "hello", token, client: "reedr-cli" }));
socket.onclose = (event) => {
  if (done < sentences.length) console.error(`closed early: ${event.code} ${event.reason}`);
  process.exit(done < sentences.length ? 1 : 0);
};
socket.onmessage = (event) => {
  if (typeof event.data !== "string") {
    if (!header) return;
    const now = performance.now();
    const sha = createHash("sha256")
      .update(Buffer.from(event.data as ArrayBuffer))
      .digest("hex");
    console.log(
      `#${header.i}p${header.part}  ${sha.slice(0, 16)}  gen ${((now - last) / 1000).toFixed(2)}s  audio ${(header.ms / 1000).toFixed(2)}s`,
    );
    last = now;
    socket.send(JSON.stringify({ type: "played", job: "cli", i: header.i }));
    if (header.last && ++done === sentences.length) {
      console.log(`total ${((now - startedAt) / 1000).toFixed(2)}s`);
      socket.close();
    }
    return;
  }
  const parsed = parseServerMessage(event.data);
  if (!parsed.ok) throw new Error(parsed.error);
  const message = parsed.value;
  if (message.type === "ready") {
    console.log(
      `ready: ${message.engine} devices=${message.devices.join(",")} exact=${JSON.stringify(message.exact)}`,
    );
    last = performance.now();
    socket.send(
      JSON.stringify({
        type: "speak",
        job: "cli",
        voice,
        device,
        preprocess: false,
        from: 0,
        sentences,
      }),
    );
  } else if (message.type === "audio") {
    header = message;
  } else if (message.type === "notice" || message.type === "error") {
    console.log(`${message.type}: ${message.message}`);
  }
};
