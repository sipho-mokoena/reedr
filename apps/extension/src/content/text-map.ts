/**
 * Turns the text of a page (or a selection) into one string, and remembers where every character of it
 * lives in the DOM. The segmenter then works on a plain string, and a sentence's offsets map back to DOM
 * Ranges for highlighting, while a click point maps forward to a text position for click-to-jump.
 *
 * Blocks (paragraphs, headings, list items…) are separated by a blank line, which the segmenter treats as a
 * hard sentence boundary. Code blocks and tables are not read out: each becomes one short spoken line
 * that, when highlighted, covers the whole block.
 */

export interface TextBlock {
  kind: "code" | "table";
  /** Offsets of the spoken placeholder line in `text`. */
  start: number;
  end: number;
  /** The block's own content (whitespace collapsed, capped), for the AI cleanup to describe in a short line. */
  raw: string;
}

export interface TextMap {
  text: string;
  blocks: TextBlock[];
  /** The DOM ranges that cover text[start, end). One per text node; a code/table line covers its whole block. */
  rangesFor(start: number, end: number): Range[];
  /** The text position of a DOM point, or null if that text is not part of this map. */
  positionAt(node: Node, offset: number): number | null;
}

const BLOCK_SELECTOR =
  "p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th,dd,dt,figcaption,div,section,article,tr,caption,summary," +
  "header,footer,main,aside,nav,address,details,fieldset,form,figure,ul,ol,dl,tbody,thead,tfoot";
const NEVER_READ = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "SVG",
  "CANVAS",
  "IFRAME",
  "SELECT",
  "TEXTAREA",
  "BUTTON",
  "OPTION",
  "HEAD",
  "TITLE",
]);
const MAX_RAW_CHARS = 600;
const NOTE = { code: "There is a code block here.", table: "There is a table here." } as const;

interface Entry {
  node: Text;
  /** The part of the node that is included (a selection can clip it). */
  from: number;
  to: number;
}

const isSpace = (ch: string) =>
  ch === " " || ch === "\n" || ch === "\t" || ch === "\r" || ch === "\f" || ch === " ";

/** The outermost `pre` or `table` around a node: that whole element is one code/table block. */
function specialAncestor(node: Node): { el: Element; kind: "code" | "table" } | null {
  let found: { el: Element; kind: "code" | "table" } | null = null;
  for (let el = node.parentElement; el; el = el.parentElement) {
    if (el.tagName === "TABLE") found = { el, kind: "table" };
    else if (el.tagName === "PRE" && found?.kind !== "table") found = { el, kind: "code" };
  }
  return found;
}

function makeHiddenCheck() {
  const cache = new Map<Element, boolean>();
  const hidden = (el: Element | null): boolean => {
    if (!el) return false;
    const known = cache.get(el);
    if (known !== undefined) return known;
    let result =
      NEVER_READ.has(el.tagName.toUpperCase()) ||
      el.hasAttribute("hidden") ||
      el.getAttribute("aria-hidden") === "true";
    if (!result) {
      const view = el.ownerDocument.defaultView;
      const style = view?.getComputedStyle(el);
      result = style?.display === "none" || style?.visibility === "hidden";
    }
    result = result || hidden(el.parentElement);
    cache.set(el, result);
    return result;
  };
  return hidden;
}

function build(entries: Entry[]): TextMap {
  const chars: string[] = [];
  const nodeOf: number[] = [];
  const offsetOf: number[] = [];
  const blockOf: number[] = [];
  const nodes: Text[] = [];
  const positions = new Map<Text, { from: number; at: number[] }>();
  const specials: {
    el: Element;
    kind: "code" | "table";
    start: number;
    end: number;
    nodes: Text[];
  }[] = [];

  const push = (ch: string, node: number, offset: number, block: number) => {
    chars.push(ch);
    nodeOf.push(node);
    offsetOf.push(offset);
    blockOf.push(block);
  };
  const trimEnd = () => {
    while (chars.length && chars.at(-1) === " ") {
      chars.pop();
      nodeOf.pop();
      offsetOf.pop();
      blockOf.pop();
    }
  };

  let previous: Element | null = null;
  let atBlockStart = true;
  let currentSpecial: (typeof specials)[number] | null = null;

  for (const { node, from, to } of entries) {
    const special = specialAncestor(node);
    const key = special?.el ?? node.parentElement?.closest(BLOCK_SELECTOR) ?? node.parentElement;
    const blank = !/\S/.test(node.data.slice(from, to).replaceAll("\u00a0", " "));
    // Formatting whitespace between blocks says nothing and must not start a new block.
    if (blank && key !== previous) continue;
    if (key !== previous) {
      if (chars.length) {
        trimEnd();
        for (const ch of "\n\n") push(ch, -1, 0, -1);
      }
      previous = key;
      atBlockStart = true;
      currentSpecial = null;
    }

    if (special) {
      if (!currentSpecial) {
        const start = chars.length;
        const block = specials.length;
        for (const ch of NOTE[special.kind]) push(ch, -1, 0, block);
        currentSpecial = {
          el: special.el,
          kind: special.kind,
          start,
          end: chars.length,
          nodes: [],
        };
        specials.push(currentSpecial);
      }
      currentSpecial.nodes.push(node);
      positions.set(node, { from: 0, at: [currentSpecial.start] });
      atBlockStart = false;
      continue;
    }

    const nodeIndex = nodes.push(node) - 1;
    const at: number[] = [];
    for (let c = from; c < to; c++) {
      at[c - from] = chars.length;
      const ch = node.data[c] as string;
      if (isSpace(ch)) {
        if (atBlockStart || chars.at(-1) === " ") continue;
        push(" ", nodeIndex, c, -1);
      } else {
        push(ch, nodeIndex, c, -1);
        atBlockStart = false;
      }
    }
    at[to - from] = chars.length;
    positions.set(node, { from, at });
  }
  trimEnd();

  const text = chars.join("");
  const wholeNode = (node: Text) => {
    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    return range;
  };

  return {
    text,
    blocks: specials.map(({ kind, start, end, nodes }) => ({
      kind,
      start,
      end,
      raw: nodes
        .map((node) => node.data)
        .join(kind === "code" ? "" : " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_RAW_CHARS),
    })),
    rangesFor(start, end) {
      const ranges: Range[] = [];
      let run: { node: number; first: number; last: number } | null = null;
      const flush = () => {
        if (!run) return;
        const node = nodes[run.node] as Text;
        const range = node.ownerDocument.createRange();
        range.setStart(node, run.first);
        range.setEnd(node, run.last + 1);
        ranges.push(range);
        run = null;
      };
      const seenBlocks = new Set<number>();
      for (let i = Math.max(0, start); i < Math.min(end, text.length); i++) {
        const block = blockOf[i] as number;
        if (block >= 0) {
          flush();
          if (!seenBlocks.has(block)) {
            seenBlocks.add(block);
            for (const node of specials[block]!.nodes) ranges.push(wholeNode(node));
          }
          continue;
        }
        const node = nodeOf[i] as number;
        if (node < 0) {
          flush();
        } else if (run && run.node === node) {
          run.last = offsetOf[i] as number;
        } else {
          flush();
          run = { node, first: offsetOf[i] as number, last: offsetOf[i] as number };
        }
      }
      flush();
      return ranges;
    },
    positionAt(node, offset) {
      if (node.nodeType !== 3) return null;
      const info = positions.get(node as Text);
      if (!info) return null;
      const index = Math.min(Math.max(offset - info.from, 0), info.at.length - 1);
      return info.at[index] ?? null;
    },
  };
}

function textNodesUnder(root: Node, include: (node: Text) => boolean): Text[] {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const found: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (include(node as Text)) found.push(node as Text);
  }
  return found;
}

/**
 * The text of whole elements, in document order (used for the readable part of a page).
 * `accept` can exclude elements whose own text should not be read (e.g. what Readability dropped).
 */
export function mapFromRoots(
  roots: Element[],
  accept: (el: Element) => boolean = () => true,
): TextMap {
  const hidden = makeHiddenCheck();
  const entries: Entry[] = [];
  const seen = new Set<Text>();
  for (const root of roots) {
    for (const node of textNodesUnder(
      root,
      (n) => !hidden(n.parentElement) && accept(n.parentElement as Element),
    )) {
      if (seen.has(node)) continue;
      seen.add(node);
      entries.push({ node, from: 0, to: node.data.length });
    }
  }
  return build(entries);
}

/** The text inside a selection range, clipped at both ends. */
export function mapFromRange(range: Range): TextMap {
  const hidden = makeHiddenCheck();
  const entries: Entry[] = [];
  const root = range.commonAncestorContainer;
  const candidates = root.nodeType === 3 ? [root as Text] : textNodesUnder(root, () => true);
  for (const node of candidates) {
    if (!range.intersectsNode(node) || hidden(node.parentElement)) continue;
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : node.data.length;
    if (to > from) entries.push({ node, from, to });
  }
  return build(entries);
}
