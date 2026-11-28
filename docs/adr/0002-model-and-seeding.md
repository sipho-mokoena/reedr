# ADR 0002: the model is KittenTTS 2 _mini_ (a feed-forward model), seeded per sentence

Status: accepted

## Context

The brief pointed at the autoregressive KittenTTS 2 API (`kittentts2/model.py`: `generate_stream`,
`device=`, `advanced={"seed": ...}`, `do_sample=True`) but pinned `KittenML/kitten-tts-2-mini`.
That repository's `config.json` has `"type": "KITTEN2_TINY"`, so `KittenTTS(...)` returns
`KittenTTS2Tiny` (`kittenml/kittentts2_tiny/model.py`), a different family:

- a StyleTTS-style feed-forward model (ONNX int8 by default, or float32 PyTorch), not a language model;
- `generate_stream(text, voice, language, speed)` yields one chunk per sentence-end split;
- no `advanced=`, no `seed`, no `do_sample`;
- the iSTFTNet decoder draws random noise from the **global torch RNG** (`torch_model.py`:
  "The decoder adds random noise, as in ONNX"). The ONNX runtime graph has unseeded random ops, so it
  cannot be made reproducible.

## Decision

- Keep the pinned model (`KittenML/kitten-tts-2-mini` @ `8e89ae2a718ee4bb893c67d67657e520e6112faf`,
  recorded in `pins.json`, read by both the worker and the server).
- Use the **PyTorch backend** (`backend="torch"`, float32, `device="cpu"|"cuda"`), never ONNX.
- Seed by calling `torch.manual_seed(seed)` immediately before each `generate_stream`. `manual_seed`
  also seeds every CUDA generator. The seed is `deriveSeed(text, voice, revision)` from `@reedr/core`.
- One worker **process** per device, one generation at a time (seeding is process-global).
- **Warm up before the first seeded generation.** The torch backend loads weights lazily inside the
  first `generate` call, and that initialisation consumes random numbers after the seed was set. Measured:
  the first sentence of a fresh process hashed differently from the same sentence later
  (`53191a0f…` vs `e6f45d0c…`). Generating a throwaway sentence at start-up removes it; verified identical
  across separate processes.
- The worker self-checks at load: the same seeded sentence twice must give identical bytes, reported as
  `exact` in its `ready` frame.

## Consequences

- All of the brief's determinism rules (seed independent of position, process per device, device-excluded
  cache) hold unchanged; only the seeding call differs from the brief's `advanced={"seed"}`.
- Generation is fast: about 0.04 RTF on the Quadro RTX 4000 and 0.2 RTF on the Xeon.
- Sentences longer than a few hundred characters are split by the model's own front end; the client also
  splits at commas (parts share an index).
