import { Headphones } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SelectionWidgetProps {
  /** Viewport position of the widget's top-left corner. */
  x: number;
  y: number;
  onListen: () => void;
}

/** The small button that appears next to selected text: press it to have the selection read aloud. */
export function SelectionWidget({ x, y, onListen }: SelectionWidgetProps) {
  return (
    <div className="fixed z-[2147483647]" style={{ left: x, top: y }}>
      <Button
        size="sm"
        className="rounded-full"
        style={{ boxShadow: "0 4px 14px rgba(0,0,0,0.28)" }}
        aria-label="Listen to the selection"
        // Pressing the button must not clear the selection it is about to read.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onListen}
      >
        <Headphones data-icon="inline-start" />
        Listen
      </Button>
    </div>
  );
}
