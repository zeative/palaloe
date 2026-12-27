import * as React from "react";
import { cn } from "@/utils/classname";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        data-slot="input"
        className={cn(
          "border-input bg-background hover:border-subtle-foreground/45 file:text-foreground placeholder:text-subtle-foreground focus-visible:border-subtle-foreground focus-visible:ring-ring/8 touch:h-11 touch:text-base flex h-9 w-full rounded-md border px-3 py-1.5 text-sm transition-[border-color,box-shadow] duration-(--duration-fast) file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-3 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          "aria-invalid:border-destructive aria-invalid:ring-destructive/15",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
