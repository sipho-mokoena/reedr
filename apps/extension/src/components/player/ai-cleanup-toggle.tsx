import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export interface AiCleanupToggleProps {
  checked: boolean;
  /** Whether the server can run the AI cleanup (it needs the `claude` command). */
  available: boolean;
  onChange: (checked: boolean) => void;
}

export function AiCleanupToggle({ checked, available, onChange }: AiCleanupToggleProps) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="reedr-ai">Clean up text with AI</Label>
        <Switch
          id="reedr-ai"
          checked={checked && available}
          disabled={!available}
          onCheckedChange={onChange}
        />
      </div>
      {!available && (
        <p className="text-xs text-muted-foreground">AI cleanup unavailable on this server.</p>
      )}
    </div>
  );
}
