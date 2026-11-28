"""What this machine can do, learned without loading the model."""

import json

from .engine import LANGUAGE, MODEL_REPO, MODEL_REVISION, hf_home


def probe() -> dict:
    hf_home()
    import kittenml
    import torch
    from huggingface_hub import hf_hub_download

    config = json.loads(open(hf_hub_download(MODEL_REPO, "config.json", revision=MODEL_REVISION)).read())
    return {
        "devices": ["cpu"] + (["gpu"] if torch.cuda.is_available() else []),
        "repo": MODEL_REPO,
        "revision": MODEL_REVISION,
        "voices": [voice["name"] for voice in config["voices"][LANGUAGE]],
        "versions": {"torch": torch.__version__, "kittenml": kittenml.__version__},
    }
