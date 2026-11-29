import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { voiceLook } from "@/lib/voices";

export interface VoiceAvatarProps {
  name: string;
  /** Diameter in px. */
  size?: number;
  className?: string;
}

/** A voice's face: there are no photos, so a soft gradient of its own hue and its initial. */
export function VoiceAvatar({ name, size = 52, className }: VoiceAvatarProps) {
  const { hue, initial } = voiceLook(name);
  return (
    <Avatar className={cn("after:hidden", className)} style={{ width: size, height: size }}>
      <AvatarFallback
        className="font-semibold text-white"
        style={{
          fontSize: Math.round(size * 0.4),
          background: `linear-gradient(150deg, oklch(0.74 0.1 ${hue}), oklch(0.52 0.12 ${(hue + 28) % 360}))`,
          textShadow: "0 1px 2px rgb(0 0 0 / 25%)",
        }}
      >
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}
