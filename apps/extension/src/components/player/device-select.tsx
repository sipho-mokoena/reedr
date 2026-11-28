import type { Device, DeviceChoice } from "@reedr/core";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { deviceOptions } from "@/lib/device-options";

export interface DeviceSelectProps {
  value: DeviceChoice;
  /** Devices the server reported in `ready`. The GPU is greyed out when it is not among them. */
  available: Device[];
  /** Whether each device is known to be bit-exact; `false` is labelled "fast, not bit-exact". */
  exact?: Partial<Record<Device, boolean | null>>;
  onChange: (value: DeviceChoice) => void;
}

export function DeviceSelect({ value, available, exact, onChange }: DeviceSelectProps) {
  const hasGpu = available.includes("gpu");
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="reedr-device">Device</Label>
      <Select value={value} onValueChange={(v) => onChange(v as DeviceChoice)}>
        <SelectTrigger id="reedr-device" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {deviceOptions(available, exact).map((option) => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!hasGpu && <p className="text-xs text-muted-foreground">GPU unavailable on this server.</p>}
      {hasGpu && exact?.gpu === false && (
        <p className="text-xs text-muted-foreground">
          The GPU is fast but not bit-exact: the same sentence may sound slightly different each
          time.
        </p>
      )}
    </div>
  );
}
