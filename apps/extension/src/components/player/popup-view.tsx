import type { Device, DeviceChoice } from "@reedr/core";
import type { PlayerView } from "@/lib/view-model";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { AiCleanupToggle } from "./ai-cleanup-toggle";
import { DeviceSelect } from "./device-select";
import { NoticeAlert } from "./notice-alert";
import { PlayerControls, type PlayerControlsProps } from "./player-controls";
import { SpeedControl } from "./speed-control";
import { StatusBadge } from "./status-badge";
import { VoiceSelect } from "./voice-select";

export interface PopupViewProps extends Omit<PlayerControlsProps, "view"> {
  view: PlayerView;
  voice: string;
  voices: string[];
  device: DeviceChoice;
  devices: Device[];
  exact?: Partial<Record<Device, boolean | null>>;
  speed: number;
  aiCleanup: boolean;
  aiAvailable: boolean;
  showWidget: boolean;
  onShowWidget: (on: boolean) => void;
  onVoice: (voice: string) => void;
  onDevice: (device: DeviceChoice) => void;
  onSpeed: (speed: number) => void;
  onAiCleanup: (on: boolean) => void;
  onOpenOptions: () => void;
}

export function PopupView(props: PopupViewProps) {
  const { view } = props;
  return (
    <Card className="w-80 rounded-none border-0 shadow-none">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>reedr</CardTitle>
        <StatusBadge status={view.status} />
      </CardHeader>
      <CardContent className="grid gap-4">
        {view.position && <p className="text-sm text-muted-foreground">{view.position}</p>}
        {view.notice && <NoticeAlert level={view.notice.level} message={view.notice.message} />}
        <PlayerControls {...props} />
        <Separator />
        <VoiceSelect value={props.voice} voices={props.voices} onChange={props.onVoice} />
        <DeviceSelect
          value={props.device}
          available={props.devices}
          exact={props.exact}
          onChange={props.onDevice}
        />
        <SpeedControl value={props.speed} onChange={props.onSpeed} />
        <AiCleanupToggle
          checked={props.aiCleanup}
          available={props.aiAvailable}
          onChange={props.onAiCleanup}
        />
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="reedr-widget">Show button when selecting text</Label>
          <Switch
            id="reedr-widget"
            checked={props.showWidget}
            onCheckedChange={props.onShowWidget}
          />
        </div>
        <button
          type="button"
          className="text-left text-xs text-muted-foreground underline"
          onClick={props.onOpenOptions}
        >
          Server settings
        </button>
      </CardContent>
    </Card>
  );
}
