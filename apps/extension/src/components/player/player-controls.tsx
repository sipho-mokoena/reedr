import { Pause, Play, SkipBack, SkipForward, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlayerView } from "@/lib/view-model";

export interface PlayerControlsProps {
  view: PlayerView;
  onRead: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
}

/** Back / play-pause / stop / forward. The centre button is "read" when idle, pause when playing, resume when paused. */
export function PlayerControls({
  view,
  onRead,
  onPause,
  onResume,
  onStop,
  onPrev,
  onNext,
}: PlayerControlsProps) {
  const main = view.can.pause
    ? { label: "Pause", icon: <Pause />, onClick: onPause }
    : view.can.resume
      ? { label: "Resume", icon: <Play />, onClick: onResume }
      : { label: "Read aloud", icon: <Play />, onClick: onRead };
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Playback controls">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous sentence"
        disabled={!view.can.prev}
        onClick={onPrev}
      >
        <SkipBack />
      </Button>
      <Button size="icon-lg" aria-label={main.label} onClick={main.onClick}>
        {main.icon}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next sentence"
        disabled={!view.can.next}
        onClick={onNext}
      >
        <SkipForward />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Stop"
        disabled={!view.can.stop}
        onClick={onStop}
      >
        <Square />
      </Button>
    </div>
  );
}
