import { ChevronDown, Ellipsis, SkipBack, SkipForward, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useRef } from "react";
import { dockControls } from "@/lib/dock";
import { formatSpeed } from "@/lib/speed";
import type { PlayerView } from "@/lib/view-model";
import { cn } from "@/lib/utils";
import { VoiceAvatar } from "@/components/voices/voice-avatar";
import { DockSheet } from "./dock-sheet";
import { IconButton } from "./icon-button";
import { PlayButton } from "./play-button";

export type DockSheetKind = "speed" | "voice" | "settings";

export interface ReadingDockProps {
  view: PlayerView;
  speed: number;
  voice: string;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** In a short window the expanded dock scrolls instead of running off the screen. */
  scrolls?: boolean;
  sheet: DockSheetKind | null;
  onSheetChange: (sheet: DockSheetKind | null) => void;
  /** What each sheet shows. */
  sheets: Record<DockSheetKind, React.ReactNode>;
  /** A short notice beside the dock. */
  toast?: React.ReactNode;
  onPause: () => void;
  onResume: () => void;
  onRetry: () => void;
  onPrev: () => void;
  onNext: () => void;
  onStop: () => void;
}

const SHEET_LABEL: Record<DockSheetKind, string> = {
  speed: "Speed",
  voice: "Voice",
  settings: "Settings",
};

function Divider() {
  return <span aria-hidden className="my-0.5 h-px w-6 bg-white/[0.08]" />;
}

/**
 * The in-page player: a slim column of round buttons on the right edge of the window. No panel, no status
 * words: the play button's icon and ring say what is happening.
 */
export function ReadingDock(props: ReadingDockProps) {
  const { view, sheet, onSheetChange, collapsed } = props;
  const controls = dockControls(view);
  const dock = useRef<HTMLDivElement>(null);
  const anchors = {
    speed: useRef<HTMLButtonElement>(null),
    voice: useRef<HTMLButtonElement>(null),
    settings: useRef<HTMLButtonElement>(null),
  };
  const close = useCallback(() => onSheetChange(null), [onSheetChange]);
  if (!controls.visible) return null;

  const toggle = (kind: DockSheetKind) => onSheetChange(sheet === kind ? null : kind);
  const primary =
    controls.primary === "pause"
      ? props.onPause
      : controls.primary === "resume"
        ? props.onResume
        : props.onRetry;
  const sheetButton = (kind: DockSheetKind) => ({
    ref: anchors[kind],
    "aria-haspopup": "dialog" as const,
    "aria-expanded": sheet === kind,
    onClick: () => toggle(kind),
    className: cn(sheet === kind && "bg-accent text-foreground"),
  });

  return (
    // Centred without a transform: a transform would make the fixed sheet position relative to the dock.
    <div className="fixed inset-y-0 right-4 z-[2147483647] my-auto h-fit font-sans">
      <div
        ref={dock}
        role="region"
        aria-label="reedr player"
        className="flex flex-col items-center gap-1 rounded-[32px] border border-white/[0.06] bg-card p-1.5 text-card-foreground"
        style={{
          boxShadow: "0 14px 40px rgb(0 0 0 / 32%), 0 2px 6px rgb(0 0 0 / 18%)",
          ...(props.scrolls && !collapsed
            ? { maxHeight: "calc(100vh - 16px)", overflowY: "auto", scrollbarWidth: "none" }
            : {}),
        }}
      >
        <PlayButton
          kind={controls.primary}
          busy={controls.busy}
          progress={controls.progress}
          onClick={primary}
        />
        {!collapsed && (
          <>
            {controls.steps && (
              <>
                <IconButton
                  label="Previous sentence"
                  disabled={!controls.steps.prev}
                  onClick={props.onPrev}
                >
                  <SkipBack fill="currentColor" />
                </IconButton>
                <IconButton
                  label="Next sentence"
                  disabled={!controls.steps.next}
                  onClick={props.onNext}
                >
                  <SkipForward fill="currentColor" />
                </IconButton>
              </>
            )}
            <Divider />
            <IconButton label={`Speed ${formatSpeed(props.speed)}`} {...sheetButton("speed")}>
              <span className="text-[11px] font-semibold tracking-tight tabular-nums">
                {formatSpeed(props.speed)}
              </span>
            </IconButton>
            <IconButton label={`Voice ${props.voice}`} {...sheetButton("voice")}>
              <VoiceAvatar name={props.voice} size={26} />
            </IconButton>
            <IconButton label="Settings" {...sheetButton("settings")}>
              <SlidersHorizontal />
            </IconButton>
            <Divider />
            <IconButton label="Stop reading" onClick={props.onStop}>
              <X />
            </IconButton>
          </>
        )}
        <IconButton
          label={collapsed ? "More controls" : "Fewer controls"}
          aria-expanded={!collapsed}
          className="size-7 text-muted-foreground"
          onClick={() => {
            onSheetChange(null);
            props.onCollapsedChange(!collapsed);
          }}
        >
          {collapsed ? <Ellipsis /> : <ChevronDown />}
        </IconButton>
      </div>
      {props.toast && (
        <div className="absolute top-2 right-full mr-3 flex flex-col items-end gap-2">
          {props.toast}
        </div>
      )}
      {sheet && !collapsed && (
        <DockSheet label={SHEET_LABEL[sheet]} anchor={anchors[sheet]} dock={dock} onClose={close}>
          {props.sheets[sheet]}
        </DockSheet>
      )}
    </div>
  );
}
