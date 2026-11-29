export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const EDGE = 8;
const GAP = 6;

/**
 * Where the listen button goes for a selection whose last line is `line`: right after the end of the
 * line, centred on it; under the end if the line reaches the right edge (or the dock), above if there is
 * no room below. Always inside the viewport, and left of `reserveRight` pixels kept for the dock.
 */
export function widgetPosition(
  line: Box,
  viewport: { width: number; height: number },
  size: { width: number; height: number },
  reserveRight = 0,
): { x: number; y: number } {
  const maxX = viewport.width - reserveRight - size.width - EDGE;
  const maxY = viewport.height - size.height - EDGE;
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, maxX));
  const clampY = (y: number) => Math.max(EDGE, Math.min(y, maxY));
  const beside = line.right + GAP;
  if (beside <= maxX)
    return { x: clampX(beside), y: clampY((line.top + line.bottom) / 2 - size.height / 2) };
  const below = line.bottom + GAP;
  const y = below <= maxY ? below : line.top - size.height - GAP;
  return { x: clampX(line.right - size.width), y: clampY(y) };
}
