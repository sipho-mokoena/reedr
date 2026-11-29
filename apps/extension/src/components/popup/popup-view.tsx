import type { Device, DeviceChoice } from "@reedr/core";
import { ChevronLeft, Server, SkipBack, SkipForward, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/dock/icon-button";
import { PlayButton, type PlayKind } from "@/components/dock/play-button";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { SpeedPanel } from "@/components/speed/speed-panel";
import { ToastPill } from "@/components/toast/toast-pill";
import { VoiceAvatar } from "@/components/voices/voice-avatar";
import { VoiceGrid } from "@/components/voices/voice-grid";
import { dockControls } from "@/lib/dock";
import { formatSpeed } from "@/lib/speed";
import { toastFor } from "@/lib/toast";
import type { PlayerView } from "@/lib/view-model";
import { cn } from "@/lib/utils";

export type PopupPanel = "speed" | "voice" | "settings";

export interface PopupViewProps {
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
  /** Which panel is open at first (stories). */
  initialPanel?: PopupPanel | null;
  onShowWidget: (on: boolean) => void;
  onRead: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onVoice: (voice: string) => void;
  onDevice: (device: DeviceChoice) => void;
  onSpeed: (speed: number) => void;
  onAiCleanup: (on: boolean) => void;
  onOpenOptions: () => void;
}

const PANEL_LABEL: Record<PopupPanel, string> = {
  speed: "Speed",
  voice: "Voice",
  settings: "Settings",
};

function Tile({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl bg-secondary text-sm font-semibold tabular-nums outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
    >
      {children}
    </button>
  );
}

/** The toolbar popup: the same controls as the page's dock, laid out for a small window. */
export function PopupView(props: PopupViewProps) {
  const { view } = props;
  const [panel, setPanel] = useState<PopupPanel | null>(props.initialPanel ?? null);
  const controls = dockControls(view);
  const kind: PlayKind = controls.visible ? controls.primary : "play";
  const primary = {
    pause: props.onPause,
    resume: props.onResume,
    retry: props.onRead,
    play: props.onRead,
  }[kind];
  const reading = view.progress !== null;

  return (
    <div className="flex w-80 flex-col gap-4 bg-background p-4 font-sans text-foreground">
      <header className="flex h-8 items-center justify-between">
        <span className="pl-1 text-[15px] font-semibold tracking-tight">reedr</span>
        <span className="flex items-center gap-0.5">
          {view.can.stop && (
            <IconButton
              label="Stop reading"
              hint="bottom"
              className="size-8"
              onClick={props.onStop}
            >
              <X />
            </IconButton>
          )}
          <IconButton label="Server" hint="bottom" className="size-8" onClick={props.onOpenOptions}>
            <Server />
          </IconButton>
        </span>
      </header>

      <section aria-label="Playback" className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-5">
          <IconButton
            label="Previous sentence"
            hint="bottom"
            disabled={!view.can.prev}
            onClick={props.onPrev}
          >
            <SkipBack fill="currentColor" />
          </IconButton>
          <PlayButton
            size="lg"
            kind={kind}
            busy={controls.visible && controls.busy}
            progress={controls.visible ? controls.progress : null}
            onClick={primary}
          />
          <IconButton
            label="Next sentence"
            hint="bottom"
            disabled={!view.can.next}
            onClick={props.onNext}
          >
            <SkipForward fill="currentColor" />
          </IconButton>
        </div>
        <p
          className={cn("h-4 text-xs text-muted-foreground tabular-nums", !reading && "invisible")}
          aria-label={
            reading
              ? `Sentence ${view.progress!.current + 1} of ${view.progress!.total}`
              : undefined
          }
        >
          {reading && `${view.progress!.current + 1} / ${view.progress!.total}`}
        </p>
        {view.notice && <ToastPill toast={toastFor(view.notice)} />}
      </section>

      {panel === null ? (
        <nav aria-label="Options" className="grid grid-cols-3 gap-2">
          <Tile label={`Speed ${formatSpeed(props.speed)}`} onClick={() => setPanel("speed")}>
            {formatSpeed(props.speed)}
          </Tile>
          <Tile label={`Voice ${props.voice}`} onClick={() => setPanel("voice")}>
            <VoiceAvatar name={props.voice} size={24} />
            <span className="max-w-full truncate px-1 text-xs font-medium">{props.voice}</span>
          </Tile>
          <Tile label="Settings" onClick={() => setPanel("settings")}>
            <SlidersHorizontal className="size-5" aria-hidden />
          </Tile>
        </nav>
      ) : (
        <section
          aria-label={PANEL_LABEL[panel]}
          className="flex flex-col gap-3 rounded-3xl bg-card p-4"
        >
          <div className="-mt-1 -ml-1 flex items-center">
            <IconButton label="Back" hint="none" className="size-8" onClick={() => setPanel(null)}>
              <ChevronLeft />
            </IconButton>
          </div>
          {panel === "speed" && (
            <SpeedPanel value={props.speed} wordsLeft={view.wordsLeft} onChange={props.onSpeed} />
          )}
          {panel === "voice" && (
            <VoiceGrid
              value={props.voice}
              voices={props.voices}
              onChange={props.onVoice}
              size={48}
            />
          )}
          {panel === "settings" && (
            <SettingsPanel
              device={props.device}
              devices={props.devices}
              exact={props.exact}
              aiCleanup={props.aiCleanup}
              aiAvailable={props.aiAvailable}
              onDevice={props.onDevice}
              onAiCleanup={props.onAiCleanup}
              selectionButton={{ on: props.showWidget, onChange: props.onShowWidget }}
            />
          )}
        </section>
      )}
    </div>
  );
}
