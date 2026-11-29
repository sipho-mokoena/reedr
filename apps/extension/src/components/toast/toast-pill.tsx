import {
  AlertCircle,
  Cpu,
  FileX,
  Info,
  KeyRound,
  SkipForward,
  SparklesIcon,
  UserX,
  WifiOff,
  X,
} from "lucide-react";
import type { Toast, ToastKind } from "@/lib/toast";
import { cn } from "@/lib/utils";

const ICONS: Record<ToastKind, typeof Info> = {
  gpu: Cpu,
  ai: SparklesIcon,
  token: KeyRound,
  offline: WifiOff,
  empty: FileX,
  skip: SkipForward,
  voice: UserX,
  error: AlertCircle,
  info: Info,
};

export interface ToastPillProps {
  toast: Toast;
  onDismiss?: () => void;
  className?: string;
}

/** A short notice in a pill: an icon and two to four words. The full message is its tooltip. */
export function ToastPill({ toast, onDismiss, className }: ToastPillProps) {
  const Icon = ICONS[toast.kind];
  const error = toast.level === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      aria-label={toast.detail}
      title={toast.detail}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-full border bg-card pr-1.5 pl-3 text-sm font-medium whitespace-nowrap text-card-foreground motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2",
        error ? "border-destructive/50" : "border-border",
        !onDismiss && "pr-3.5",
        className,
      )}
      style={{ boxShadow: "0 8px 24px rgb(0 0 0 / 28%)" }}
    >
      <Icon aria-hidden className={cn("size-4", error ? "text-destructive" : "text-primary")} />
      <span aria-hidden>{toast.text}</span>
      {onDismiss && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="grid size-6 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
