# ADR 0001: `@crxjs/vite-plugin` for the extension build

Status: accepted

## Context

The extension (MV3, React, Tailwind/shadcn) must build with the Vite+ toolchain (`vp build`, which runs
Vite 8 on Rolldown via `@voidzero-dev/vite-plus-core`). Candidates from the brief: `@crxjs/vite-plugin`, WXT.

## Decision

Use **`@crxjs/vite-plugin` 3.0.0**, configured from a typed `manifest.config.ts`.

## Why

- It declares `vite: ^8` as a peer and **built cleanly on the Vite+ toolchain** on the first try: service
  worker, popup, options page, manifest rewriting and HMR-ready dev server all work with `vp build`.
- It adds nothing in the way of an opinionated app framework, so the Vite+ commands (`vp dev`, `vp build`,
  `vp test`, `vp check`) stay the interface. WXT would bring its own CLI and project layout on top of
  Vite, which sits awkwardly next to `vp`.
- The one page crxjs does not know about, the offscreen document (created at run time, never in the
  manifest), is added as an extra Rollup input in `vite.config.ts`.

## Verified

- `vp build` produces `apps/extension/dist` (manifest, service-worker loader, popup, options, offscreen).
- The built extension was loaded into Chromium (`--load-extension`) and driven end to end by
  `apps/extension/tests/e2e` (run with `REEDR_E2E=1`): read a selection, pause/resume, recover after the
  offscreen document disappears, bad token, options page, popup.
- Storybook (`@storybook/react-vite` 10) builds on the same Vite 8; its config removes the crxjs plugin
  because Storybook is not an extension.

## Consequences

- Generated shadcn files are excluded from `vp fmt`/`vp lint` so they stay byte-identical to the CLI output
  (ADR-free rule from the brief: only theme tokens may change).
- TypeScript 7 (native) is in use: `baseUrl` is removed, `paths` resolve relative to the tsconfig.
