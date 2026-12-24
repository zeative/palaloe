"use client";

import * as React from "react";
import { cn } from "@/utils/classname";

const Checkbox = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    type="checkbox"
    ref={ref}
    role="checkbox"
    className={cn(
      "border-input bg-background size-4 shrink-0 rounded-[4px] border shadow-sm transition-colors",
      "focus-visible:ring-ring focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
      "disabled:cursor-not-allowed disabled:opacity-50",
      "accent-primary checked:bg-primary checked:border-primary",
      className,
    )}
    {...props}
  />
));
Checkbox.displayName = "Checkbox";

export { Checkbox };
