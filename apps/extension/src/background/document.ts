import {
  cleanSentence,
  segmentSentences,
  sha256Hex,
  splitIntoParts,
  windowOf,
  type BlockInput,
  type SentenceInput,
} from "@reedr/core";

/** Longest piece sent to the synthesiser as one part. */
export const MAX_PART_CHARS = 300;

export interface DocumentSentence {
  /** Position in this document, consecutive from 0. This is the index the protocol and the player use. */
  i: number;
  /** What will be spoken (after rule-based cleanup). */
  text: string;
  /** Index of the sentence in the segmenter's output for the original text; the DOM mapping uses this. */
  source: number;
}

/** A frozen snapshot of what the user asked to have read. Later page changes never alter it. */
export interface ReadingDocument {
  id: string;
  sentences: DocumentSentence[];
  /** Code and table blocks: which document sentences make each one up. */
  blocks: { kind: "code" | "table"; sentences: number[]; raw: string }[];
}

export function buildDocument(
  text: string,
  blocks: { kind: "code" | "table"; start: number; end: number; raw: string }[] = [],
): ReadingDocument {
  const sentences: DocumentSentence[] = [];
  const blockSentences = blocks.map(() => [] as number[]);
  for (const sentence of segmentSentences(text)) {
    const spoken = cleanSentence(sentence.text);
    if (!spoken) continue;
    const i = sentences.length;
    sentences.push({ i, text: spoken, source: sentence.index });
    blocks.forEach((block, b) => {
      if (sentence.start >= block.start && sentence.end <= block.end) blockSentences[b]!.push(i);
    });
  }
  return {
    id: sha256Hex(text).slice(0, 16),
    sentences,
    blocks: blocks
      .map((b, n) => ({ kind: b.kind, sentences: blockSentences[n]!, raw: b.raw }))
      .filter((b) => b.sentences.length > 0),
  };
}

/** The blocks that still lie ahead (from `from` on), in the protocol's shape. */
export function wireBlocks(doc: ReadingDocument, from: number): BlockInput[] {
  return doc.blocks
    .map((block) => ({
      kind: block.kind,
      sentences: block.sentences.filter((i) => i >= from).map((i) => ({ i, text: block.raw })),
    }))
    .filter((block) => block.sentences.length > 0);
}

/** The sentences from `from` on, in the protocol's shape, with long ones split into parts sharing an index. */
export function wireSentences(
  doc: ReadingDocument,
  from: number,
  options: { context?: boolean } = {},
): SentenceInput[] {
  // The AI cleanup works in fixed windows, so it needs the whole window the reading starts in. The earlier
  // sentences of that window go along as context (the server does not speak them).
  const first = options.context ? windowOf(from).start : from;
  return doc.sentences
    .filter((s) => s.i >= first)
    .flatMap((s) => splitIntoParts(s.text, MAX_PART_CHARS).map((text) => ({ i: s.i, text })));
}
