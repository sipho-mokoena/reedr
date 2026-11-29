import { useEffect, useRef } from "react";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  MAX_SPEED,
  MIN_SPEED,
  SPEED_STEP,
  clampSpeed,
  formatSpeed,
  speedFraction,
} from "@/lib/speed";

/** Tick marks every quarter, longer at whole speeds (1×, 2×, 3×). */
const TICKS = Array.from(
  { length: (MAX_SPEED - MIN_SPEED) / 0.25 + 1 },
  (_, n) => MIN_SPEED + n * 0.25,
);

export interface SpeedSliderProps {
  value: number;
  onChange: (speed: number) => void;
  className?: string;
}

/**
 * A tall slider in the spirit of a meter: the emerald fill rises from the bottom over a dim green track,
 * with recessive tick marks. Composes shadcn's Slider (vertical).
 */
export function SpeedSlider({ value, onChange, className }: SpeedSliderProps) {
  const root = useRef<HTMLDivElement>(null);
  // shadcn's Slider puts the slider role on its thumb and does not forward a name to it.
  useEffect(() => {
    const thumb = root.current?.querySelector("[role=slider]");
    thumb?.setAttribute("aria-label", "Speed");
    thumb?.setAttribute("aria-valuetext", formatSpeed(value));
  }, [value]);
  return (
    <div ref={root} className={cn("relative h-full w-14", className)}>
      <Slider
        orientation="vertical"
        min={MIN_SPEED}
        max={MAX_SPEED}
        step={SPEED_STEP}
        value={[value]}
        onValueChange={([v]) => onChange(clampSpeed(v ?? 1))}
        className={cn(
          "h-full! min-h-0! w-full!",
          "[&_[data-slot=slider-track]]:w-full! [&_[data-slot=slider-track]]:rounded-2xl! [&_[data-slot=slider-track]]:bg-primary-track!",
          "[&_[data-slot=slider-range]]:rounded-b-2xl [&_[data-slot=slider-range]]:bg-primary!",
          "[&_[data-slot=slider-thumb]]:h-1.5! [&_[data-slot=slider-thumb]]:w-8! [&_[data-slot=slider-thumb]]:rounded-full! [&_[data-slot=slider-thumb]]:border-0! [&_[data-slot=slider-thumb]]:bg-white! [&_[data-slot=slider-thumb]]:cursor-grab",
          "[&_[data-slot=slider-thumb]]:focus-visible:ring-4! [&_[data-slot=slider-thumb]]:focus-visible:ring-ring/60!",
        )}
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 inset-y-[3px]">
        {TICKS.map((tick) => {
          const major = Number.isInteger(tick);
          const below = tick <= value;
          return (
            <span
              key={tick}
              className={cn(
                "absolute left-1/2 h-px -translate-x-1/2 rounded-full",
                major ? "w-6" : "w-3.5",
                below ? "bg-primary-foreground/35" : "bg-foreground/20",
              )}
              style={{ bottom: `${speedFraction(tick) * 100}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}
