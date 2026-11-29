import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

export type PlayKind = "play" | "pause" | "resume" | "retry";

const LOOK = {
  play: { icon: Play, label: "Read aloud" },
  resume: { icon: Play, label: "Resume" },
  pause: { icon: Pause, label: "Pause" },
  retry: { icon: RotateCcw, label: "Try again" },
} as const;

const SIZES = { md: { box: 52, button: 40, icon: 18 }, lg: { box: 76, button: 60, icon: 24 } };

export interface PlayButtonProps {
  kind: PlayKind;
  /** How far through the reading (0–1), drawn as a ring; null for no ring. */
  progress?: number | null;
  /** Waiting for audio: the ring turns. */
  busy?: boolean;
  size?: keyof typeof SIZES;
  /** Overrides the accessible name (e.g. "Listen to the selection"). */
  label?: string;
  onClick: () => void;
  onMouseDown?: (event: React.MouseEvent) => void;
}

/**
 * The one bold element: an emerald button whose ring shows how far the reading has got.
 * The ring is a meter (dataviz): the fill in the accent, the track a dim step of the same green.
 */
export function PlayButton({
  kind,
  progress = null,
  busy = false,
  size = "md",
  label,
  onClick,
  onMouseDown,
}: PlayButtonProps) {
  const { icon: Icon, label: name } = LOOK[kind];
  const s = SIZES[size];
  const stroke = 3;
  const r = s.box / 2 - stroke / 2;
  const circumference = 2 * Math.PI * r;
  const showRing = busy || progress !== null;
  const filled = busy ? 0.22 : Math.min(1, Math.max(0, progress ?? 0));
  return (
    <span
      className="relative inline-grid place-items-center"
      style={{ width: s.box, height: s.box }}
    >
      {showRing && (
        <svg
          aria-hidden
          width={s.box}
          height={s.box}
          className={cn(
            "pointer-events-none absolute inset-0 -rotate-90",
            busy && "motion-safe:animate-spin",
          )}
          style={busy ? { animationDuration: "1.1s" } : undefined}
        >
          <circle
            cx={s.box / 2}
            cy={s.box / 2}
            r={r}
            fill="none"
            stroke="var(--primary-track)"
            strokeWidth={stroke}
          />
          <circle
            cx={s.box / 2}
            cy={s.box / 2}
            r={r}
            fill="none"
            stroke="var(--primary)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${filled * circumference} ${circumference}`}
            className="transition-[stroke-dasharray] duration-500 motion-reduce:transition-none"
          />
        </svg>
      )}
      <button
        type="button"
        aria-label={label ?? name}
        aria-busy={busy || undefined}
        onClick={onClick}
        onMouseDown={onMouseDown}
        className="grid cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground transition-[transform,filter] outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-95 motion-reduce:transition-none"
        style={{ width: s.button, height: s.button }}
      >
        <Icon
          aria-hidden
          fill={kind === "retry" ? "none" : "currentColor"}
          strokeWidth={kind === "retry" ? 2.25 : 0}
          style={{
            width: s.icon,
            height: s.icon,
            marginLeft: kind === "play" || kind === "resume" ? 2 : 0,
          }}
        />
      </button>
    </span>
  );
}
