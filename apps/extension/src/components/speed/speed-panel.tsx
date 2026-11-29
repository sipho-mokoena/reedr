import { Minus, Plus, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  MAX_SPEED,
  MIN_SPEED,
  SPEED_PRESETS,
  formatDuration,
  formatSpeed,
  nudgeSpeed,
  timeLeftMinutes,
  wordsPerMinute,
} from "@/lib/speed";
import { SpeedSlider } from "./speed-slider";

export interface SpeedPanelProps {
  value: number;
  /** Words still to read; with none, the time left is not shown. */
  wordsLeft?: number;
  onChange: (speed: number) => void;
}

/** The speed sheet: the value with − and +, presets, and a tall slider. Applies at once. */
export function SpeedPanel({ value, wordsLeft = 0, onChange }: SpeedPanelProps) {
  const preset = SPEED_PRESETS.find((p) => Math.abs(p - value) < 0.001);
  return (
    <div className="flex gap-4" role="group" aria-label="Speed">
      <div className="flex w-52 flex-col gap-4">
        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            variant="secondary"
            className="size-10 rounded-xl"
            aria-label="Slower"
            disabled={value <= MIN_SPEED}
            onClick={() => onChange(nudgeSpeed(value, -1))}
          >
            <Minus />
          </Button>
          <output
            aria-live="polite"
            className="text-[40px] leading-none font-semibold tracking-tight tabular-nums"
          >
            {formatSpeed(value)}
          </output>
          <Button
            variant="secondary"
            className="size-10 rounded-xl"
            aria-label="Faster"
            disabled={value >= MAX_SPEED}
            onClick={() => onChange(nudgeSpeed(value, 1))}
          >
            <Plus />
          </Button>
        </div>
        <p className="flex items-center justify-center gap-3 text-xs text-muted-foreground tabular-nums">
          <span title="Words per minute">{wordsPerMinute(value)} wpm</span>
          {wordsLeft > 0 && (
            <span className="inline-flex items-center gap-1" title="Time left">
              <Timer aria-hidden className="size-3.5" />
              {formatDuration(timeLeftMinutes(wordsLeft, value))}
            </span>
          )}
        </p>
        <ToggleGroup
          type="single"
          value={preset === undefined ? "" : String(preset)}
          onValueChange={(v) => v && onChange(Number(v))}
          spacing={2}
          className="grid w-full grid-cols-3"
          aria-label="Preset speeds"
        >
          {SPEED_PRESETS.map((p) => (
            <ToggleGroupItem
              key={p}
              value={String(p)}
              aria-label={formatSpeed(p)}
              className="h-10 rounded-xl bg-secondary text-sm tabular-nums hover:bg-accent data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              {formatSpeed(p)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <SpeedSlider value={value} onChange={onChange} className="h-auto self-stretch" />
    </div>
  );
}
