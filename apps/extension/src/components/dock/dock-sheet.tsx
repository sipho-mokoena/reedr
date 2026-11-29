import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { sheetPlacement } from "@/lib/dock";

export interface DockSheetProps {
  label: string;
  /** The button that opened the sheet: the sheet lines up with it, and focus returns to it. */
  anchor: RefObject<HTMLElement | null>;
  /** The dock: the sheet opens to its left. */
  dock: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: React.ReactNode;
}

const FOCUSABLE = "button:not(:disabled), [role=slider], input, [tabindex]:not([tabindex='-1'])";

/**
 * A sheet beside the dock (speed, voice, settings). Not a portal: it has to stay inside the page's Shadow
 * DOM, where our styles are. Escape and a press outside close it; focus moves in and comes back.
 */
export function DockSheet({ label, anchor, dock, onClose, children }: DockSheetProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; maxHeight: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const a = anchor.current?.getBoundingClientRect();
      const d = dock.current?.getBoundingClientRect();
      const s = sheet.current;
      if (!a || !d || !s) return;
      setPlace(
        sheetPlacement({
          anchorY: a.top + a.height / 2,
          dockLeft: d.left,
          sheet: { width: s.offsetWidth, height: s.scrollHeight },
          viewport: { width: window.innerWidth, height: window.innerHeight },
        }),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [anchor, dock]);

  // Focus moves in once the sheet is placed.
  const placed = place !== null;
  useEffect(() => {
    if (!placed) return;
    (
      sheet.current?.querySelector<HTMLElement>("[aria-checked=true], [data-state=on]") ??
      sheet.current?.querySelector<HTMLElement>(FOCUSABLE)
    )?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    const opener = anchor.current;
    const inside = (event: Event) => {
      const path = event.composedPath();
      return (
        (sheet.current !== null && path.includes(sheet.current)) ||
        (opener !== null && path.includes(opener))
      );
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
      opener?.focus({ preventScroll: true });
    };
    const press = (event: PointerEvent) => {
      if (!inside(event)) onClose();
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", press, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", press, true);
    };
  }, [anchor, onClose]);

  return (
    <div
      ref={sheet}
      role="dialog"
      aria-label={label}
      className="fixed z-10 overflow-y-auto overscroll-contain rounded-[28px] border border-white/[0.06] bg-card p-5 text-card-foreground [scrollbar-width:thin] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2 motion-safe:duration-150"
      style={{
        // Off screen (not hidden: hidden elements cannot take focus) until measured.
        left: place?.left ?? -9999,
        top: place?.top ?? 0,
        maxHeight: place?.maxHeight,
        // Tailwind's shadows rely on @property, which shadow roots ignore.
        boxShadow: "0 18px 50px rgb(0 0 0 / 38%), 0 2px 8px rgb(0 0 0 / 20%)",
      }}
    >
      {children}
    </div>
  );
}
