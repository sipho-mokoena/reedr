import { Check, ChevronUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface ChoiceOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface ChoiceMenuProps {
  label: string;
  value: string;
  options: ChoiceOption[];
  onChange: (value: string) => void;
}

/**
 * A dropdown that opens inline. The in-page player lives in a Shadow DOM, and shadcn's Select renders its list
 * into document.body, outside the shadow root and so outside our styles; this is the same control composed
 * from shadcn's Button and Card so it works there.
 */
export function ChoiceMenu({ label, value, options, onChange }: ChoiceMenuProps) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        className="w-full justify-between"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${current}`}
        onClick={() => setOpen(!open)}
      >
        <span className="truncate">
          <span className="text-muted-foreground">{label}: </span>
          {current}
        </span>
        <ChevronUp data-icon="inline-end" className={open ? "" : "rotate-180"} />
      </Button>
      {open && (
        <Card
          className="absolute right-0 bottom-full left-0 z-10 mb-1 max-h-56 gap-0 overflow-auto p-1"
          style={{ boxShadow: "0 8px 24px rgba(0,0,0,0.2)" }}
          role="menu"
          aria-label={label}
        >
          {options.map((option) => (
            <Button
              key={option.value}
              variant="ghost"
              size="sm"
              className="justify-start"
              role="menuitemradio"
              aria-checked={option.value === value}
              disabled={option.disabled}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              <span className="inline-flex size-4 items-center">
                {option.value === value && <Check />}
              </span>
              {option.label}
            </Button>
          ))}
        </Card>
      )}
    </div>
  );
}
