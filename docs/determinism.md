# Determinism evidence

Pinned: model `KittenML/kitten-tts-2-mini@8e89ae2a718ee4bb893c67d67657e520e6112faf`, kittenml 0.9.8,
torch 2.11.0+cu130 (see `workers/kitten/uv.lock`). Voice Diana. Text: the CLI client's default paragraph
(8 sentences). Server started with `REEDR_CACHE=off` so every request is generated.

`bun apps/server/src/cli/client.ts --device cpu|gpu` prints `#<sentence>p<part> <sha256 prefix> gen <s> audio <s>`.

| sentence | CPU sha256 (first 16 hex) | GPU sha256 (first 16 hex) |
| -------: | ------------------------- | ------------------------- |
|        0 | 541a9b9be2dfee71          | 0438088fb2cd082b          |
|        1 | 2b9a6bda99f79c95          | 00750aa1167fa547          |
|        2 | 72b94d2be1dd2a78          | 13a4bf47fdc9f758          |
|        3 | 802e55875019672d          | 1166ac2fd4961451          |
|        4 | b64b752f468f8283          | 9c54c88e2b6304e2          |
|        5 | cb252fb79f56c463          | fa876d131f68db14          |
|        6 | 6431cf233bacd957          | ee3f6cb559e94946          |
|        7 | 79c71748eb4ad3bd          | 669cd2a1be727431          |

- CPU run 1 = CPU run 2 (all 8 hashes), GPU run 1 = GPU run 2 (all 8).
- A CPU job and a GPU job run **at the same time** (separate worker processes) reproduce their solo hashes exactly.
- Typical generation time per sentence: CPU 0.25–0.7 s, GPU 0.07–0.13 s. The first request after a worker
  loads costs 6–8 s (model load plus warm-up and self-check).
- CPU ≠ GPU bytes for the same sentence; see ADR 0003.
- pytest (`workers/kitten/tests/test_real_model.py`, run with `-m model`) asserts the same properties through
  the worker's stdio protocol, including the concurrent CPU+GPU case.
