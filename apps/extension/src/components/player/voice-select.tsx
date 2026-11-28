import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";

export interface VoiceSelectProps {
  value: string;
  voices: string[];
  onChange: (voice: string) => void;
}

export function VoiceSelect({ value, voices, onChange }: VoiceSelectProps) {
  // Keep the saved voice selectable even when the server list has not loaded yet.
  const options = voices.includes(value) ? voices : [value, ...voices];
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="reedr-voice">Voice</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="reedr-voice" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((voice) => (
            <SelectItem key={voice} value={voice}>
              {voice}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
