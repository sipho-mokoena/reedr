import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PINS = json.loads((ROOT.parent.parent / "pins.json").read_text())


@pytest.mark.model
def test_probe_reports_devices_voices_revision_and_versions_without_loading_the_model():
    out = subprocess.run(
        [sys.executable, "-m", "reedr_worker", "probe"], cwd=ROOT, capture_output=True, check=True, timeout=120
    ).stdout
    probe = json.loads(out.decode().strip().splitlines()[-1])
    assert probe["devices"][0] == "cpu"
    assert probe["revision"] == PINS["model"]["revision"]
    assert probe["repo"] == PINS["model"]["repo"]
    assert "Diana" in probe["voices"]
    assert set(probe["versions"]) >= {"torch", "kittenml"}
