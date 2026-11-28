"""Does this device give bit-identical output for a seed? Checked, not assumed."""

from typing import Callable


def check_exact(run: Callable[[], bytes]) -> tuple[bool, str | None]:
    """Run the same seeded generation twice. Returns (exact, note); note says why not."""
    try:
        first, second = run(), run()
    except RuntimeError as error:
        if "deterministic" in str(error):
            return False, str(error)
        raise
    if first != second:
        return False, "two identical seeded runs produced different audio (outputs differ)"
    return True, None
