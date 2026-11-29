# reedr

A Chrome extension that reads web pages aloud, with speech from a self-hosted
[KittenTTS 2](https://github.com/KittenML/KittenTTS) server that can run locally or on another machine.

```
apps/extension   Chrome MV3 extension (React + shadcn/ui)
apps/server      Elysia WebSocket server (Bun)
workers/kitten   Python worker: generates audio, nothing else
packages/core    Pure TypeScript shared by all of them
docs/            ADRs (docs/adr), protocol, determinism evidence
```

## Install

Grab the two files from the [latest release](https://github.com/sipho-mokoena/reedr/releases/latest).

1. **Server** (Linux x64; needs [uv](https://docs.astral.sh/uv/) and systemd; an NVIDIA GPU is optional):

   ```sh
   tar xzf reedr-server-*-linux-x64.tar.gz && cd reedr-server && ./install.sh
   ```

   It sets up the worker's Python environment (the first run downloads CUDA PyTorch, a few GB), installs the
   binary to `~/.local/bin`, starts a systemd user service on `127.0.0.1:18026`, and prints the token.

2. **Extension**: unzip `reedr-extension-*.zip`, open `chrome://extensions` (any Chromium browser), switch on
   **Developer mode**, **Load unpacked**, pick the folder.
3. Open the extension's **Options**, enter `127.0.0.1:18026` and the token, **Test**, **Save**.

To build the release files yourself: `./deploy/release.sh <version>`.

## Setup (from source)

Requirements: Vite+ (`vp`), Bun, uv, Node 22+, and for the GPU an NVIDIA driver.

```sh
vp install                              # JS dependencies
cd workers/kitten && uv sync            # Python env with CUDA torch (also runs on CPU)
```

`uv sync` creates `workers/kitten/.venv` from `uv.lock` (torch 2.11.0+cu130). The model
(`KittenML/kitten-tts-2-mini`, pinned in `pins.json`) downloads on first use into `~/.local/share/reedr/hf`.

## Running the server

As a service (systemd user unit, starts at boot, restarts on failure):

```sh
./deploy/install-service.sh              # compiles apps/server to one binary and installs + starts the service
systemctl --user status reedr-server     # logs: journalctl --user -u reedr-server -f
```

The binary goes to `~/.local/bin/reedr-server`; config and caches to `~/.config/reedr/` (`config.json` holds the
random token, generated on first start, mode 0600). The worker's Python env stays in this repo
(`workers/kitten/.venv`), so keep the repo where it is or re-run the installer after moving it.

Or by hand, from a checkout: `cd apps/server && bun src/main.ts` (config in `.reedr/`, gitignored).
It listens on `127.0.0.1:18026` only. Workers load on first use per device and unload after 10 idle minutes.

Environment: `REEDR_PORT`, `REEDR_CONFIG_DIR`, `REEDR_WORKER_DIR`, `REEDR_LOOKAHEAD` (sentences ahead of the last played, default 4),
`REEDR_IDLE_UNLOAD_MS`, `REEDR_CACHE=off`, `REEDR_CACHE_INCLUDE_DEVICE=1`, `REEDR_PYTHON`.

Try it from the terminal (prints a sha256 and generation time per sentence):

```sh
bun apps/server/src/cli/client.ts --device cpu
bun apps/server/src/cli/client.ts --device gpu
```

## Loading the extension in Chrome

```sh
vp run -r build                          # builds apps/extension/dist
```

1. Open `chrome://extensions`, switch on **Developer mode**, choose **Load unpacked** and select `apps/extension/dist`.
2. Open the extension's **Options** page, enter the server address (`127.0.0.1:18026` locally) and the token from
   `.reedr/config.json`, press **Test connection**, then **Save**.
3. Read something, any of these ways:
   - **Select text** on a page: a small round play button appears beside the selection. Press it.
   - **Right-click → Read aloud** (on a selection, or anywhere on a page to read the article).
   - The toolbar popup's play button, or the shortcut Alt+Shift+R (Alt+Shift+P pauses/resumes, Alt+Shift+S stops;
     rebind at `chrome://extensions/shortcuts`).

   With nothing selected, reedr reads the article (found with Mozilla Readability). The sentence being spoken is
   highlighted in green and the page scrolls along unless you scroll yourself. While reading, a slim column of round
   buttons sits on the right edge of the window: play/pause (its ring shows how far the reading has got), back and
   forward a sentence, speed, voice, settings (device, AI cleanup, the selection button) and stop. Speed, voice and
   settings open beside it and apply at once; Escape closes them. Click any sentence to jump to it. Code blocks and
   tables are announced, not read out. Navigating the tab away stops the reading.

Chrome closes the offscreen audio document after about 30 seconds of silence. reedr notices, recreates it,
reconnects and carries on from the current sentence when you resume.

Component stories: `cd apps/extension && npx storybook dev -p 6006` (or `npx storybook build`).

## Tests

```sh
vp test run                               # TypeScript: core, server, extension
vp check                                  # format, lint, types
cd workers/kitten && .venv/bin/python -m pytest -m "not model"   # fast worker tests
cd workers/kitten && .venv/bin/python -m pytest -m model         # real model, CPU and GPU (slow)
cd apps/server && REEDR_REAL=1 vp test run real-stack            # Elysia + real worker
cd apps/extension && REEDR_E2E=1 vp test run e2e                 # built extension in real Chromium (fake worker)
```

## Protocol and worker

- WebSocket protocol v1: see `packages/core/src/protocol.ts`.
- Worker stdio framing: `docs/worker-protocol.md`.
- Why the seeding and caching work the way they do: `docs/adr/0002`, `docs/adr/0003`.

## Clean up text with AI (optional, off by default)

Turn it on in the settings of the popup or the in-page dock. The server then asks `claude` (Haiku, run locked down: no tools, no
MCP, a neutral working directory) to tidy each window of sentences: numbers and abbreviations spoken out, page
furniture ("Share this", "Subscribe") dropped, code and tables described in one line. It needs the `claude`
command installed and signed in on the **server** machine; if it is missing, fails or takes more than 25 s, reedr
reads the rule-based text and tells you. Answers are recorded under `.reedr/llm-cache` and replayed, so a window is
only ever sent once. The text of the window being cleaned is sent to Anthropic; nothing else leaves your machine.

Environment: `REEDR_LLM=off` disables it, `REEDR_LLM_TIMEOUT_MS`, `REEDR_CLAUDE` (path to the command).
Record a fixture from the live model: `bun apps/server/src/cli/record-llm.ts <input.json> <dir>`.

## Remote access over Tailscale (documented only; nothing here runs it)

The server only ever listens on `127.0.0.1`. To reach it from another machine, expose it with Tailscale
on the machine that runs the server:

```sh
tailscale serve --bg --https=443 http://127.0.0.1:18026
```

The extension then connects to `wss://<machine>.ts.net/ws` with the same token. Do not use `tailscale funnel`;
the token is the only authentication and the endpoint should stay inside your tailnet.
