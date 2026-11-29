export type ToastKind =
  | "gpu"
  | "ai"
  | "token"
  | "offline"
  | "empty"
  | "skip"
  | "voice"
  | "error"
  | "info";

export interface Toast {
  level: "notice" | "error";
  kind: ToastKind;
  /** What is shown: two to four words. */
  text: string;
  /** The full message, for the tooltip and screen readers. */
  detail: string;
}

const RULES: [RegExp, ToastKind, string][] = [
  [/gpu unavailable/i, "gpu", "GPU unavailable"],
  [/ai cleanup unavailable/i, "ai", "No AI"],
  [/token/i, "token", "Wrong token"],
  [/could not reach|did not answer|unreachable/i, "offline", "Can't reach server"],
  [/nothing to read/i, "empty", "Nothing to read"],
  [/^skipped a sentence/i, "skip", "Sentence skipped"],
  [/unknown voice/i, "voice", "Unknown voice"],
];

/** The short toast for a notice from the player or the server (their messages are sentences). */
export function toastFor(notice: { level: "notice" | "error"; message: string }): Toast {
  const { level, message } = notice;
  for (const [pattern, kind, text] of RULES)
    if (pattern.test(message)) return { level, kind, text, detail: message };
  if (level === "error") return { level, kind: "error", text: "Server error", detail: message };
  const words = message.replace(/[.!]+$/, "").split(/\s+/);
  const text = words.length > 4 ? `${words.slice(0, 4).join(" ")}…` : words.join(" ");
  return { level, kind: "info", text, detail: message };
}
