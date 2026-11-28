import type { Device, DeviceChoice } from "@reedr/core";
import { AiCleanupToggle } from "@/components/player/ai-cleanup-toggle";
import { SpeedControl } from "@/components/player/speed-control";
import { deviceOptions } from "@/lib/device-options";
import { ChoiceMenu } from "./choice-menu";

export interface PlayerSettingsProps {
  voice: string;
  voices: string[];
  device: DeviceChoice;
  devices: Device[];
  exact?: Partial<Record<Device, boolean | null>>;
  speed: number;
  aiCleanup: boolean;
  aiAvailable: boolean;
  onVoice: (voice: string) => void;
  onDevice: (device: DeviceChoice) => void;
  onSpeed: (speed: number) => void;
  onAiCleanup: (on: boolean) => void;
}

/** Voice, device, speed and AI cleanup, as shown inside the floating player. */
export function PlayerSettings(props: PlayerSettingsProps) {
  const voices = props.voices.includes(props.voice) ? props.voices : [props.voice, ...props.voices];
  return (
    <div className="grid gap-3 border-t pt-3">
      <SpeedControl value={props.speed} onChange={props.onSpeed} />
      <div className="grid grid-cols-2 gap-2">
        <ChoiceMenu
          label="Voice"
          value={props.voice}
          options={voices.map((v) => ({ value: v, label: v }))}
          onChange={props.onVoice}
        />
        <ChoiceMenu
          label="Device"
          value={props.device}
          options={deviceOptions(props.devices, props.exact)}
          onChange={(value) => props.onDevice(value as DeviceChoice)}
        />
      </div>
      <AiCleanupToggle
        checked={props.aiCleanup}
        available={props.aiAvailable}
        onChange={props.onAiCleanup}
      />
    </div>
  );
}
