import type { Device, DeviceChoice } from "@reedr/core";
import { Cpu, MousePointerClick, Sparkles } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { deviceOptions } from "@/lib/device-options";
import { cn } from "@/lib/utils";

export interface SettingsPanelProps {
  device: DeviceChoice;
  devices: Device[];
  exact?: Partial<Record<Device, boolean | null>>;
  aiCleanup: boolean;
  /** Whether the server can run the AI cleanup (it needs the `claude` command). */
  aiAvailable: boolean;
  onDevice: (device: DeviceChoice) => void;
  onAiCleanup: (on: boolean) => void;
  /** The listen button next to selected text; omitted where it does not apply. */
  selectionButton?: { on: boolean; onChange: (on: boolean) => void };
}

function Row({
  icon: Icon,
  label,
  title,
  children,
  muted,
}: {
  icon: typeof Cpu;
  label: string;
  title?: string;
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3" title={title}>
      <span className={cn("flex items-center gap-2.5 text-sm", muted && "text-muted-foreground")}>
        <Icon aria-hidden className="size-4 text-muted-foreground" />
        {label}
      </span>
      {children}
    </div>
  );
}

/** Device, AI cleanup and the selection button. Each change applies at once. */
export function SettingsPanel(props: SettingsPanelProps) {
  const options = deviceOptions(props.devices, props.exact);
  return (
    <div className="grid w-64 gap-1.5">
      <Row icon={Cpu} label="Device">
        <ToggleGroup
          type="single"
          value={props.device}
          onValueChange={(v) => v && props.onDevice(v as DeviceChoice)}
          spacing={0}
          aria-label="Device"
          className="rounded-xl bg-secondary p-0.5"
        >
          {options.map((o) => (
            <ToggleGroupItem
              key={o.value}
              value={o.value}
              disabled={o.disabled}
              aria-label={o.hint}
              title={o.hint}
              className="h-8 rounded-[10px]! px-2.5 text-xs font-medium text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              {o.label}
              {o.inexact && (
                <span aria-hidden className="-ml-0.5 text-[10px] opacity-80">
                  ≈
                </span>
              )}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Row>
      <Row
        icon={Sparkles}
        label="AI"
        title={props.aiAvailable ? "Clean up text with AI" : "No AI on this server"}
        muted={!props.aiAvailable}
      >
        <Switch
          aria-label="Clean up text with AI"
          checked={props.aiCleanup && props.aiAvailable}
          disabled={!props.aiAvailable}
          onCheckedChange={props.onAiCleanup}
        />
      </Row>
      {props.selectionButton && (
        <Row icon={MousePointerClick} label="Selection" title="Listen button next to selected text">
          <Switch
            aria-label="Listen button next to selected text"
            checked={props.selectionButton.on}
            onCheckedChange={props.selectionButton.onChange}
          />
        </Row>
      )}
    </div>
  );
}
