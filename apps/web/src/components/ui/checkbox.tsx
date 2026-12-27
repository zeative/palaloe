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
      "border-input bg-background hover:border-subtle-foreground/60 touch:size-5.5 touch:rounded-md size-4 shrink-0 cursor-pointer appearance-none rounded-[5px] border bg-center bg-no-repeat transition-[border-color,background-color] duration-(--duration-fast)",
      "checked:border-primary checked:bg-primary checked:bg-[image:var(--tick)] checked:shadow-none",
      "focus-visible:ring-ring/50 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
      "disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Checkbox.displayName = "Checkbox";

export { Checkbox };
