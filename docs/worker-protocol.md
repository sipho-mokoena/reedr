# Worker stdio protocol

`workers/kitten` is a thin Python process that Elysia spawns, one per device (`cpu`, `cuda`). It
generates audio and does nothing else. It runs **one generation at a time**: torch seeding is
process-global, so two generations in one process would corrupt each other's seed.

Start: `python -m reedr_worker --device cpu|cuda` (cwd `workers/kitten`, using its `.venv`).
Capabilities: `python -m reedr_worker probe` prints one JSON line `{"devices":["cpu","gpu"],"torch":"..."}`.

## Framing (both directions)

```
u32 big-endian header length | u32 big-endian body length | header (compact JSON) | body bytes
```

The worker dup()s the real stdout for frames and points fd 1 at stderr, so a stray `print` or a
native library cannot corrupt the stream. Logs go to stderr.

## Requests (Elysia → worker)

| header                                         | meaning                                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `{"op":"generate","id","text","voice","seed"}` | Speak `text` with `voice`, sampling with `seed` (`torch.manual_seed`).                        |
| `{"op":"cancel","id"}`                         | Drop a queued request, or stop one between `generate_stream` chunks. Unknown ids are ignored. |
| `{"op":"shutdown"}`                            | Exit. EOF on stdin also exits.                                                                |

## Responses (worker → Elysia)

| header                                                                                           | body                           | meaning                                                           |
| ------------------------------------------------------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------- |
| `{"type":"ready","device","revision","voices":[...],"exact":bool,"exactNote"?,"versions":{...}}` | –                              | Sent once, after the model is loaded, warmed up and self-checked. |
| `{"type":"audio","id","ms","sha256"}`                                                            | WAV (mono, 16-bit PCM, 24 kHz) | Exactly one per `generate`. `sha256` is of the body.              |
| `{"type":"cancelled","id"}`                                                                      | –                              | The request was cancelled; no audio follows.                      |
| `{"type":"error","id","message"}`                                                                | –                              | The request failed; the worker keeps serving.                     |

## Determinism notes

- The model's lazy weight loading consumes random numbers, so the engine generates a warm-up
  sentence **before** any seeded generation. Without it the first sentence of a process differs.
- On `cuda` the worker sets `CUBLAS_WORKSPACE_CONFIG=:4096:8`, deterministic cuDNN and
  `torch.use_deterministic_algorithms(True)`.
- At load the worker runs the same seeded sentence twice and reports `exact`. If an operation has no
  deterministic implementation, `exact` is `false` and `exactNote` carries the exact error; the UI
  then labels the device "fast but not bit-exact".
- Chunks of one sentence (the model's own splitting at sentence ends) are joined with 0.15 s of silence,
  as `KittenTTS2Tiny.generate` does, then encoded with a stdlib `wave` writer: same samples, same bytes.
