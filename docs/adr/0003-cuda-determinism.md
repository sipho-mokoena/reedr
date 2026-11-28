# ADR 0003: CUDA determinism check and the CPU/GPU relationship

Status: accepted. Environment: Quadro RTX 4000 (sm_75), driver 595.84, torch 2.11.0+cu130, kittenml 0.9.8.

## What was tried

The GPU worker sets `CUBLAS_WORKSPACE_CONFIG=:4096:8`, `torch.backends.cudnn.deterministic = True`,
`cudnn.benchmark = False` and `torch.use_deterministic_algorithms(True)` (not `warn_only`), before loading
the model, then generates a warm-up sentence and a self-check.

## Result

- **No operation raised "does not have a deterministic implementation".** The whole model (text encoder,
  ALBERT, LSTMs, iSTFTNet decoder) runs with `use_deterministic_algorithms(True)`.
- Same seed, same text, same voice → **identical bytes**, within a process and across processes, on both
  devices (see `docs/determinism.md` for the hashes).
- The GPU worker therefore reports `exact: true`. Had an op been non-deterministic the worker would report
  `exact: false` with the verbatim error in `exactNote`, `ready` would carry it, and the UI would label the
  GPU "fast but not bit-exact". That path is implemented and unit-tested with a fake (`tests/test_determinism_check.py`).

## CPU and GPU do **not** produce the same bytes

For the same (text, voice, seed) the CPU and the GPU outputs differ (different RNG streams for the decoder
noise and different float kernels), e.g. `e6f45d0c…` on CPU vs `0d03fac1…` on CUDA for the same sentence.
The brief's rule "after the first generation, a sentence's audio is the same on CPU and GPU" is therefore
achieved **through the content-addressed cache with the device excluded from the key**: whichever device
generates a sentence first fixes its bytes, and every later request, on either device, is served from the cache.

Consequences to know about:

- Determinism is guaranteed per device, and across devices only while the cache entry exists. If an entry is
  evicted or the cache is wiped, the other device may regenerate different bytes for that sentence.
- `REEDR_CACHE_INCLUDE_DEVICE=1` (or `cacheIncludeDevice` in the config) puts the device in the key, which
  keeps CPU and GPU entries separate and makes each device fully self-consistent.
- `REEDR_CACHE=off` disables the cache for benchmarking (the CLI client's timings).
