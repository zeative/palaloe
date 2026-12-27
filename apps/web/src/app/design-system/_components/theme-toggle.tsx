"use client";

import { type TThemePreference, useTheme } from "@/components/theme";
import { cn } from "@/utils/classname";
import { Icon } from "@/components/icon";

const OPTIONS: { value: TThemePreference; label: string; icon: string }[] = [
  { value: "light", label: "Light", icon: "solar:sun-2-linear" },
  { value: "dark", label: "Dark", icon: "solar:moon-linear" },
  { value: "system", label: "System", icon: "solar:monitor-linear" },
];

/** A segmented control for the page header: every swatch below follows it. */
export function ThemeToggle() {
  const { preference, setTheme } = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="bg-muted inline-flex h-8 items-center gap-0.5 rounded-lg p-0.5"
    >
      {OPTIONS.map((option) => {
        const active = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(option.value)}
            className={cn(
              "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none",
              active &&
                "bg-background text-foreground shadow-lift dark:bg-input",
            )}
          >
            <Icon icon={option.icon} className="size-3.5" aria-hidden />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
