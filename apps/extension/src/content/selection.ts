/** Whether a node is inside something the user is editing (an input, a textarea or a contenteditable area). */
export function isEditable(node: Node | null): boolean {
  const element = node instanceof Element ? node : (node?.parentElement ?? null);
  if (!element) return false;
  if (element.closest("input, textarea")) return true;
  const owner = element.closest("[contenteditable]");
  return owner !== null && owner.getAttribute("contenteditable") !== "false";
}
