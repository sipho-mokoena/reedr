import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NoticeAlert } from "@/components/player/notice-alert";
import { PlayerControls, type PlayerControlsProps } from "@/components/player/player-controls";
import { StatusBadge } from "@/components/player/status-badge";

export interface FloatingPlayerProps extends PlayerControlsProps {
  /** Extra controls (speed, device) shown under the transport buttons. */
  children?: React.ReactNode;
}

/** The in-page player: back / play-pause / forward a sentence, stop, and what is going on. */
export function FloatingPlayer({ children, ...controls }: FloatingPlayerProps) {
  const { view } = controls;
  return (
    <Card
      className="w-80 gap-2 p-3"
      // Tailwind's shadow utilities rely on @property, which shadow roots ignore; an explicit shadow works everywhere.
      style={{ boxShadow: "0 8px 30px rgba(0,0,0,0.22)" }}
      role="region"
      aria-label="reedr player"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">reedr</span>
          <StatusBadge status={view.status} />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close player" onClick={controls.onStop}>
          <X />
        </Button>
      </div>
      {view.position && <p className="text-xs text-muted-foreground">{view.position}</p>}
      {view.notice && <NoticeAlert level={view.notice.level} message={view.notice.message} />}
      <PlayerControls {...controls} />
      {children}
    </Card>
  );
}
