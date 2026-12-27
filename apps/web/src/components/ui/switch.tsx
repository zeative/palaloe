"use client";

import * as React from "react";
import { Switch as SwitchPrimitive } from "radix-ui";

import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

type SwitchProps = React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>;

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  SwitchProps
>(({ className, disabled, ...props }, ref) => {
  // On a page someone may only look at it stays where it is.
  const canEdit = useCanEdit();
  return (
    <SwitchPrimitive.Root
      ref={ref}
      disabled={disabled || !canEdit}
      className={cn(
        "peer tap focus-visible:ring-ring/50 focus-visible:ring-offset-background data-[state=checked]:bg-primary data-[state=unchecked]:bg-input touch:h-7 touch:w-12 inline-flex h-[1.125rem] w-8 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "dark:data-[state=checked]:bg-background touch:size-6 touch:data-[state=checked]:translate-x-5 pointer-events-none block size-3.5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/20%)] transition-transform duration-(--duration-fast) data-[state=checked]:translate-x-3.5 data-[state=unchecked]:translate-x-0",
        )}
      />
    </SwitchPrimitive.Root>
  );
});
Switch.displayName = "Switch";

export { Switch };
