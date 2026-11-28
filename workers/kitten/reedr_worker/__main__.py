"""`python -m reedr_worker --device cpu|cuda` serves the stdio protocol; `... probe` prints capabilities."""

import argparse
import json
import os
import sys


def main() -> None:
    parser = argparse.ArgumentParser(prog="reedr_worker")
    parser.add_argument("command", nargs="?", choices=["serve", "probe"], default="serve")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()

    # Frames go to the original stdout; anything a library prints must not corrupt them.
    frames_out = os.fdopen(os.dup(1), "wb")
    os.dup2(2, 1)
    sys.stdout = sys.stderr

    if args.command == "probe":
        import torch

        devices = ["cpu"] + (["gpu"] if torch.cuda.is_available() else [])
        frames_out.write(json.dumps({"devices": devices, "torch": torch.__version__}).encode() + b"\n")
        frames_out.flush()
        return

    from .engine import KittenEngine
    from .loop import serve

    serve(KittenEngine(args.device), sys.stdin.buffer, frames_out)


if __name__ == "__main__":
    main()
