# ADR 0005: how reedr reads and highlights a page

Status: accepted

## Decisions

- **One string, a map back to the DOM.** The content script flattens the selection or the readable page into a
  single string (`text-map.ts`): inline markup is joined, runs of whitespace collapse, blocks are separated by a
  blank line (a hard sentence boundary). It keeps, per character, which text node and offset it came from, so a
  sentence's `[start, end)` becomes `Range[]` (one per text node) and a click point becomes a text position.
- **The service worker and the content script segment the same text with the same function.** The worker stores,
  per spoken sentence, the segmenter index it came from (`source`); the content script resolves `source` to ranges.
  No ranges cross the extension boundary.
- **Readability picks the article, on a clone.** Live elements are tagged with a temporary `data-reedr-id`, the
  clone goes through Readability (pinned 0.6.0), and the ids that survive in its output say which live elements
  to read. The tags are removed again; the page is byte-identical afterwards (tested). If Readability finds
  nothing, the whole visible body is read.
- **Selection beats page.** `auto` reads the selection if there is one, else the page. The "Listen" widget and the
  context menu/shortcut all go through the same `readTab` action, so there is one code path.
- **Code and tables are one spoken line** ("There is a code block here."), mapped to the whole block so the
  highlight covers all of it. The same blocks are sent in `speak.blocks` for the optional AI cleanup (M3).
- **Frozen at Play.** The content script keeps the text map from the extraction; the service worker keeps the
  document it built. Later page changes never alter a reading (tested in Chromium).
- **Highlight with the CSS Custom Highlight API** (`::highlight(reedr-current)`), so the page's DOM is never
  modified, and only on "sentence started playing" events.
- **Auto-scroll** keeps the sentence in the 10%–75% band of the viewport and steps aside for 4 s after the user
  last scrolled (wheel, touch, scroll keys).
- **Click-to-jump** uses `caretPositionFromPoint`; clicks on links, controls and editable areas, and clicks that
  end a text selection, are ignored.
- **UI in a Shadow DOM** (`#reedr-root`): the page's CSS cannot reach it. The Tailwind/shadcn CSS is imported with
  `?inline` and injected into the shadow root with `:root` rewritten to `:root,:host` so the theme variables resolve.
  Tailwind's shadow utilities depend on `@property`, which shadow roots ignore, so shadows are set inline.
- **State reaches the page through `chrome.storage.session`** (access level widened for content scripts), not by
  broadcasting messages; the floating player is a view of the stored session.

## Consequences

- The content script runs on every http(s) page (`content_scripts` matches), which Chrome describes as
  "read and change your data on all websites". That is inherent to an in-page widget like this.
- Pages the content script cannot run on (chrome://, the Web Store, PDF viewer) fall back to the context menu's own
  selection text, or tell the user there is nothing to read.
