# Testing seams

Tests live only at these seams (the TDD rule: no test at an unlisted seam). The brief's "Testing
expectations" section fixed them up front; this file is the record.

| #   | Seam                            | Public interface under test                                                                                                          | Catches                                                           | Misses                       |
| --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------- |
| 1   | `@reedr/core` pure functions    | `deriveSeed`, `sha256Hex`, `parseClientMessage`/`parseServerMessage`, `segmentSentences`, `cleanText`, player `reduce(state, event)` | Logic bugs, determinism regressions, protocol drift               | Wiring between processes     |
| 2   | Golden fixtures                 | saved HTML → sentences + ranges; markdown/HTML text → spoken text; recorded LLM output → spoken text                                 | Extraction and cleanup regressions on real pages                  | Pages not in the fixture set |
| 3   | Server over a real WebSocket    | `ws://127.0.0.1:<port>/ws` with a fake worker injected at the worker boundary                                                        | Auth, lookahead, seek/cancel, caching, queueing, ordering         | The real model (seam 4)      |
| 4   | Python worker over stdio        | the framed stdio protocol (`docs/worker-protocol.md`) and pytest audio hashes                                                        | Seeding, per-device determinism, cancellation between chunks      | Elysia glue                  |
| 5   | Player state machine event logs | replaying event logs into `reduce` and asserting commands                                                                            | Disconnect, seek-while-buffering, offscreen-closed, errors, skips | Real `<audio>` timing        |
| 6   | Content-script DOM              | jsdom/happy-dom pages: sentences → `Range[]` map, highlight order                                                                    | Range mapping across inline markup                                | Real Chrome rendering        |
| 7   | Storybook                       | `storybook build` plus a story per component and state                                                                               | Components that no longer render                                  | Pixel-level visuals          |

The LLM and the Python worker are always injected at their interface; tests never call the live LLM.

## Seams added while building (all at an interface the code already had)

| #   | Seam                        | Public interface under test                                                                                                                                                     |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8   | Extension controller        | `Controller.action` / `Controller.report` with a fake `Platform` (no browser)                                                                                                   |
| 9   | Offscreen document          | `ServerConnection` (fake socket), `AudioQueue` (fake `<audio>`)                                                                                                                 |
| 10  | Content script              | `mapFromRoots` / `mapFromRange` / `extractPage` / `ReadingView` on jsdom + saved HTML                                                                                           |
| 11  | LLM record/replay           | `CachingRewriter`, `ReplayRewriter`, `llmCacheKey`, `normalizeOutput`                                                                                                           |
| 12  | Built extension in Chromium | `REEDR_E2E=1`: real service worker, offscreen document, content script, `<audio>`                                                                                               |
| 13  | Extension UI logic          | `describePlayer`/`readsTab`, `dockControls`/`sheetPlacement`, speed math, `toastFor`, `voiceLook`, `deviceOptions`, `prepareShadowCss`, `widgetPosition`; `isEditable` on jsdom |
