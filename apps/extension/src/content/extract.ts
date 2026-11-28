import { Readability } from "@mozilla/readability";
import { mapFromRange, mapFromRoots, type TextMap } from "./text-map.ts";

export type ExtractKind = "selection" | "page";
export interface Extraction {
  kind: ExtractKind;
  map: TextMap;
}

const ID = "data-reedr-id";

/** Shortest selection worth reading (a stray double-click on a word should not start a reading). */
const MIN_SELECTION_CHARS = 2;

export function extractSelection(doc: Document): Extraction | null {
  const selection = doc.defaultView?.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const map = mapFromRange(range);
  return map.text.trim().length >= MIN_SELECTION_CHARS ? { kind: "selection", map } : null;
}

/**
 * The readable part of the page. Readability decides what the article is, on a clone; the live elements it
 * kept are found again through a temporary data attribute, so the text map points at the real DOM.
 */
export function extractPage(doc: Document): Extraction | null {
  const body = doc.body;
  if (!body) return null;
  const all = [...doc.querySelectorAll("*")];
  all.forEach((el, index) => el.setAttribute(ID, String(index)));
  let kept: Set<string> | null = null;
  try {
    const article = new Readability(doc.cloneNode(true) as Document, {
      charThreshold: 200,
    }).parse();
    if (article?.content) {
      const parsed = new DOMParser().parseFromString(article.content, "text/html");
      kept = new Set(
        [...parsed.querySelectorAll(`[${ID}]`)].map((el) => el.getAttribute(ID) as string),
      );
    }
  } catch {
    kept = null;
  }
  const accept = kept ? (el: Element) => kept.has(el.getAttribute(ID) ?? "") : () => true;
  const map = mapFromRoots([body], accept);
  all.forEach((el) => el.removeAttribute(ID));
  return map.text.trim() ? { kind: "page", map } : null;
}

/** A selection if there is one, otherwise the page. */
export function extract(doc: Document, mode: "auto" | ExtractKind): Extraction | null {
  if (mode !== "page") {
    const selected = extractSelection(doc);
    if (selected || mode === "selection") return selected;
  }
  return extractPage(doc);
}
