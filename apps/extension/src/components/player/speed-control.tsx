import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";

export const MIN_SPEED = 0.75;
export const MAX_SPEED = 3;

export interface SpeedControlProps {
  value: number;
  onChange: (speed: number) => void;
}

export function SpeedControl({ value, onChange }: SpeedControlProps) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="reedr-speed">Speed</Label>
        <span className="text-sm tabular-nums text-muted-foreground">
          {value.toFixed(2).replace(/\.?0+$/, "")}×
        </span>
      </div>
      <Slider
        id="reedr-speed"
        min={MIN_SPEED}
        max={MAX_SPEED}
        step={0.05}
        value={[value]}
        onValueChange={([v]) => onChange(v ?? 1)}
      />
    </div>
  );
}
