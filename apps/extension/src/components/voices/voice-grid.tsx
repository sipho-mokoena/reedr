import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { voiceList, voiceLook } from "@/lib/voices";
import { VoiceAvatar } from "./voice-avatar";

export interface VoiceGridProps {
  value: string;
  voices: string[];
  onChange: (voice: string) => void;
  /** Avatar diameter in px. */
  size?: number;
  columns?: 3 | 4;
  className?: string;
}

/** Voices as a grid of round avatars with their names. Choosing one applies at once. */
export function VoiceGrid({
  value,
  voices,
  onChange,
  size = 52,
  columns = 3,
  className,
}: VoiceGridProps) {
  return (
    <div
      className={cn(
        "max-h-[420px] overflow-y-auto overscroll-contain [scrollbar-width:thin]",
        className,
      )}
    >
      <div
        role="radiogroup"
        aria-label="Voice"
        className={cn("grid gap-x-2 gap-y-3 p-1", columns === 4 ? "grid-cols-4" : "grid-cols-3")}
      >
        {voiceList(value, voices).map((voice) => {
          const selected = voice === value;
          return (
            <button
              key={voice}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={voice}
              title={voiceLook(voice).description ?? voice}
              onClick={() => onChange(voice)}
              className="group/voice flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl p-1.5 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              <span className="relative">
                <VoiceAvatar
                  name={voice}
                  size={size}
                  className={cn(
                    "ring-offset-2 ring-offset-card transition-shadow",
                    selected
                      ? "ring-2 ring-primary"
                      : "group-hover/voice:ring-2 group-hover/voice:ring-foreground/15",
                  )}
                />
                {selected && (
                  <span className="absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "max-w-full truncate text-xs",
                  selected ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {voice}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
