import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The widget's size in px (the content script positions it). */
export const SELECTION_WIDGET_SIZE = 34;

export interface SelectionWidgetProps {
  /** Viewport position of the widget's top-left corner. */
  x: number;
  y: number;
  onListen: () => void;
}

/** A small round button beside selected text: press it to hear the selection. */
export function SelectionWidget({ x, y, onListen }: SelectionWidgetProps) {
  return (
    <div className="fixed z-[2147483647] font-sans" style={{ left: x, top: y }}>
      <Button
        aria-label="Listen to the selection"
        title="Listen"
        className="rounded-full border border-white/10 bg-card p-0 text-primary hover:bg-accent motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-75"
        style={{
          width: SELECTION_WIDGET_SIZE,
          height: SELECTION_WIDGET_SIZE,
          boxShadow: "0 4px 14px rgb(0 0 0 / 30%), 0 0 0 1px rgb(0 0 0 / 8%)",
        }}
        // Pressing the button must not clear the selection it is about to read.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onListen}
      >
        <Play aria-hidden fill="currentColor" strokeWidth={0} className="ml-0.5 size-4" />
      </Button>
    </div>
  );
}
