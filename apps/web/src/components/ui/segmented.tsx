"use client";

import { Icon } from "@/components/icon";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { cn } from "@/utils/classname";

/** One of a few, all in sight: a well with a key in it. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  wide,
  className,
}: {
  label: string;
  options: readonly { value: T; label: string; icon?: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** A field of its own: on a phone as wide as the others. */
  wide?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      value={value}
      disabled={disabled}
      // Pressing the one that is on would clear it: something is always picked.
      onValueChange={(next) => next && onChange(next as T)}
      className={cn(
        "bg-muted touch:h-10 inline-flex h-8 w-fit max-w-full items-center gap-0.5 rounded-lg p-0.5",
        wide &&
          "max-md:w-full max-md:*:flex-1 max-md:*:justify-center max-md:*:px-1",
        className,
      )}
    >
      {options.map((option) => (
        <ToggleGroup.Item
          key={option.value}
          value={option.value}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-lift dark:data-[state=on]:bg-input inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
        >
          {option.icon ? (
            <Icon
              icon={option.icon}
              className="size-3.5 max-sm:hidden"
              aria-hidden
            />
          ) : null}
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
