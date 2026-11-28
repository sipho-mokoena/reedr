/** WebSocket protocol v1. JSON control messages; every `audio` header is followed by one binary WAV frame. */

export const PROTOCOL_VERSION = 1;

export const PROTOCOL_CLOSE = {
  /** Bad or missing token, or a first message that is not `hello`. */
  badToken: 4401,
  /** A message that is not valid protocol JSON. */
  badMessage: 4400,
} as const;

export type DeviceChoice = "auto" | "cpu" | "gpu";
export type Device = "cpu" | "gpu";
export type BlockKind = "code" | "table";

export interface SentenceInput {
  /** Index of the sentence in the frozen document. Parts of one long sentence share it. */
  i: number;
  text: string;
}

export interface BlockInput {
  kind: BlockKind;
  sentences: SentenceInput[];
}

export type ClientMessage =
  | { type: "hello"; token: string; client: string }
  | {
      type: "speak";
      job: string;
      voice: string;
      device: DeviceChoice;
      preprocess: boolean;
      from: number;
      sentences: SentenceInput[];
      blocks?: BlockInput[];
    }
  | { type: "append"; job: string; sentences: SentenceInput[] }
  | { type: "played"; job: string; i: number }
  | { type: "seek"; job: string; i: number }
  | { type: "cancel"; job: string };

export type ServerMessage =
  | {
      type: "ready";
      engine: string;
      voices: string[];
      devices: Device[];
      llm: boolean;
      /** Whether each device is known to produce bit-identical audio for a seed. `null`: not checked yet. */
      exact?: Partial<Record<Device, boolean | null>>;
    }
  | { type: "audio"; job: string; i: number; part: number; last: boolean; ms: number }
  | { type: "skip"; job: string; i: number }
  | { type: "notice"; job: string; message: string }
  | { type: "error"; job: string; i?: number; message: string };

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

type Obj = Record<string, unknown>;

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** Returns an error message, or null when the sentences are valid and each index is contiguous. */
function checkSentences(value: unknown, field: string): string | null {
  if (!Array.isArray(value)) return `${field} must be an array`;
  const seen = new Set<number>();
  let previous = -1;
  for (const item of value) {
    if (!isObject(item) || !isIndex(item.i)) return `${field}: i must be a non-negative integer`;
    if (!isText(item.text)) return `${field}: text must be a non-empty string`;
    if (item.i !== previous) {
      if (seen.has(item.i)) return `${field}: parts of sentence ${item.i} are not contiguous`;
      seen.add(item.i);
      previous = item.i;
    }
  }
  return null;
}

function parseJson(raw: string): ParseResult<Obj> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail("message is not valid JSON");
  }
  if (!isObject(parsed) || typeof parsed.type !== "string") return fail("message needs a type");
  return { ok: true, value: parsed };
}

export function parseClientMessage(raw: string): ParseResult<ClientMessage> {
  const json = parseJson(raw);
  if (!json.ok) return json;
  const m = json.value;
  const need = (ok: boolean, what: string) => (ok ? null : fail(what));
  const job = () => need(isText(m.job), "job must be a non-empty string");

  let problem: { ok: false; error: string } | null;
  switch (m.type) {
    case "hello":
      problem =
        need(isText(m.token), "token must be a non-empty string") ??
        need(typeof m.client === "string", "client must be a string");
      break;
    case "speak": {
      const sentenceError = checkSentences(m.sentences, "sentences");
      problem =
        job() ??
        need(isText(m.voice), "voice must be a non-empty string") ??
        need(
          m.device === "auto" || m.device === "cpu" || m.device === "gpu",
          "device must be auto, cpu or gpu",
        ) ??
        need(typeof m.preprocess === "boolean", "preprocess must be a boolean") ??
        need(isIndex(m.from), "from must be a non-negative integer") ??
        (sentenceError ? fail(sentenceError) : null);
      if (!problem && m.blocks !== undefined) {
        if (!Array.isArray(m.blocks)) problem = fail("blocks must be an array");
        else {
          for (const block of m.blocks) {
            if (!isObject(block) || (block.kind !== "code" && block.kind !== "table")) {
              problem = fail("block kind must be code or table");
              break;
            }
            const error = checkSentences(block.sentences, "blocks.sentences");
            if (error) {
              problem = fail(error);
              break;
            }
          }
        }
      }
      break;
    }
    case "append": {
      const sentenceError = checkSentences(m.sentences, "sentences");
      problem = job() ?? (sentenceError ? fail(sentenceError) : null);
      break;
    }
    case "played":
    case "seek":
      problem = job() ?? need(isIndex(m.i), "i must be a non-negative integer");
      break;
    case "cancel":
      problem = job();
      break;
    default:
      return fail(`unknown message type ${JSON.stringify(m.type)}`);
  }
  return problem ?? { ok: true, value: m as unknown as ClientMessage };
}

export function parseServerMessage(raw: string): ParseResult<ServerMessage> {
  const json = parseJson(raw);
  if (!json.ok) return json;
  const m = json.value;
  const need = (ok: boolean, what: string) => (ok ? null : fail(what));
  let problem: { ok: false; error: string } | null;
  switch (m.type) {
    case "ready":
      problem =
        need(typeof m.engine === "string", "engine must be a string") ??
        need(
          Array.isArray(m.voices) && m.voices.every((v) => typeof v === "string"),
          "voices must be strings",
        ) ??
        need(
          Array.isArray(m.devices) && m.devices.every((d) => d === "cpu" || d === "gpu"),
          "devices must be cpu or gpu",
        ) ??
        need(typeof m.llm === "boolean", "llm must be a boolean");
      break;
    case "audio":
      problem =
        need(isText(m.job), "job must be a non-empty string") ??
        need(isIndex(m.i), "i must be a non-negative integer") ??
        need(isIndex(m.part), "part must be a non-negative integer") ??
        need(typeof m.last === "boolean", "last must be a boolean") ??
        need(typeof m.ms === "number" && m.ms >= 0, "ms must be a non-negative number");
      break;
    case "skip":
      problem =
        need(isText(m.job), "job must be a non-empty string") ??
        need(isIndex(m.i), "i must be a non-negative integer");
      break;
    case "notice":
      problem =
        need(isText(m.job), "job must be a non-empty string") ??
        need(typeof m.message === "string", "message must be a string");
      break;
    case "error":
      problem =
        need(isText(m.job), "job must be a non-empty string") ??
        need(m.i === undefined || isIndex(m.i), "i must be a non-negative integer") ??
        need(typeof m.message === "string", "message must be a string");
      break;
    default:
      return fail(`unknown message type ${JSON.stringify(m.type)}`);
  }
  return problem ?? { ok: true, value: m as unknown as ServerMessage };
}
