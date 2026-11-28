export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const GAP = 8;

/** Where the selection widget goes: under the end of the selection, above it if it would not fit, always on screen. */
export function widgetPosition(
  selection: Box,
  viewport: { width: number; height: number },
  size: { width: number; height: number },
): { x: number; y: number } {
  const x = Math.min(
    Math.max(selection.right - size.width, GAP),
    viewport.width - size.width - GAP,
  );
  const below = selection.bottom + GAP;
  const fitsBelow = below + size.height + GAP <= viewport.height;
  const y = fitsBelow ? below : Math.max(GAP, selection.top - size.height - GAP);
  return { x, y };
}
