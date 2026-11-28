import { Badge } from "@/components/ui/badge";
import type { StatusKind } from "@/lib/view-model";

const VARIANT = {
  idle: "outline",
  buffering: "secondary",
  playing: "default",
  paused: "secondary",
  error: "destructive",
} as const satisfies Record<StatusKind, "outline" | "secondary" | "default" | "destructive">;

const LABEL: Record<StatusKind, string> = {
  idle: "Ready",
  buffering: "Buffering…",
  playing: "Playing",
  paused: "Paused",
  error: "Problem",
};

export function StatusBadge({ status }: { status: StatusKind }) {
  return <Badge variant={VARIANT[status]}>{LABEL[status]}</Badge>;
}
