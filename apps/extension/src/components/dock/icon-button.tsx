import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface IconButtonProps extends Omit<
  ComponentProps<typeof Button>,
  "size" | "aria-label"
> {
  /** The button's name, read by screen readers and shown as a hint on hover and keyboard focus. */
  label: string;
  /** Which side the hint appears on. */
  hint?: "left" | "top" | "bottom" | "none";
}

const HINT_SIDE = {
  left: "right-full top-1/2 mr-2.5 -translate-y-1/2",
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
} as const;

/**
 * A round icon-only button with a hint. The hint is plain CSS (no portal), so it works inside the page's
 * Shadow DOM, where shadcn's Tooltip would render into the page's <body>, outside our styles.
 */
export function IconButton({
  label,
  hint = "left",
  className,
  children,
  variant = "ghost",
  ...props
}: IconButtonProps) {
  return (
    <span className="group/hint relative inline-flex">
      <Button
        variant={variant}
        aria-label={label}
        className={cn(
          "size-10 rounded-full text-foreground/85 hover:text-foreground focus-visible:ring-ring [&_svg:not([class*='size-'])]:size-[18px]",
          className,
        )}
        {...props}
      >
        {children}
      </Button>
      {hint !== "none" && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute z-20 rounded-lg bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background opacity-0 transition-opacity delay-0 group-hover/hint:opacity-100 group-hover/hint:delay-300 group-has-[:focus-visible]/hint:opacity-100 group-has-[[aria-expanded=true]]/hint:hidden motion-reduce:transition-none",
            HINT_SIDE[hint],
          )}
        >
          {label}
        </span>
      )}
    </span>
  );
}
