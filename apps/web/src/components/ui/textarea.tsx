import * as React from "react";
import { cn } from "@/utils/classname";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        data-slot="textarea"
        className={cn(
          "border-input bg-background hover:border-subtle-foreground/45 placeholder:text-subtle-foreground focus-visible:border-subtle-foreground focus-visible:ring-ring/8 touch:text-base flex min-h-[80px] w-full rounded-md border px-3 py-2 text-sm transition-[border-color,box-shadow] duration-(--duration-fast) focus-visible:ring-3 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          "aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

export { Textarea };
