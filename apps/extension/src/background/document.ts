import {
  cleanSentence,
  segmentSentences,
  sha256Hex,
  splitIntoParts,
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
}

export function buildDocument(text: string): ReadingDocument {
  const sentences: DocumentSentence[] = [];
  for (const sentence of segmentSentences(text)) {
    const spoken = cleanSentence(sentence.text);
    if (spoken) sentences.push({ i: sentences.length, text: spoken, source: sentence.index });
  }
  return { id: sha256Hex(text).slice(0, 16), sentences };
}

/** The sentences from `from` on, in the protocol's shape, with long ones split into parts sharing an index. */
export function wireSentences(doc: ReadingDocument, from: number): SentenceInput[] {
  return doc.sentences
    .filter((s) => s.i >= from)
    .flatMap((s) => splitIntoParts(s.text, MAX_PART_CHARS).map((text) => ({ i: s.i, text })));
}
