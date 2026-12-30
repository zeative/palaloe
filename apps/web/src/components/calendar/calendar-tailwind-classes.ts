import { inWords, t } from "@/i18n";

// Full literal class names only: Tailwind can't see classes built from `bg-${color}-500`.
type EventColorClasses = { dot: string; chip: string; text: string };

export const EVENT_COLORS: Record<string, EventColorClasses> = {
  blue: {
    dot: "bg-blue-500",
    chip: "border-l-blue-500 bg-blue-500/10 hover:bg-blue-500/15",
    text: "text-blue-800 dark:text-blue-200",
  },
  indigo: {
    dot: "bg-indigo-500",
    chip: "border-l-indigo-500 bg-indigo-500/10 hover:bg-indigo-500/15",
    text: "text-indigo-800 dark:text-indigo-200",
  },
  pink: {
    dot: "bg-pink-500",
    chip: "border-l-pink-500 bg-pink-500/10 hover:bg-pink-500/15",
    text: "text-pink-800 dark:text-pink-200",
  },
  red: {
    dot: "bg-red-500",
    chip: "border-l-red-500 bg-red-500/10 hover:bg-red-500/15",
    text: "text-red-800 dark:text-red-200",
  },
  orange: {
    dot: "bg-orange-500",
    chip: "border-l-orange-500 bg-orange-500/10 hover:bg-orange-500/15",
    text: "text-orange-800 dark:text-orange-200",
  },
  amber: {
    dot: "bg-amber-500",
    chip: "border-l-amber-500 bg-amber-500/10 hover:bg-amber-500/15",
    text: "text-amber-800 dark:text-amber-200",
  },
  emerald: {
    dot: "bg-emerald-500",
    chip: "border-l-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/15",
    text: "text-emerald-800 dark:text-emerald-200",
  },
};

export const eventColor = (color: string) =>
  EVENT_COLORS[color] ?? EVENT_COLORS.blue;

// Also consumed by `@/components/form/color-picker`; keep the shape.
export const colorOptions = inWords(() => [
  { value: "blue", label: t("Blue"), class: { base: "bg-blue-500" } },
  { value: "indigo", label: t("Indigo"), class: { base: "bg-indigo-500" } },
  { value: "pink", label: t("Pink"), class: { base: "bg-pink-500" } },
  { value: "red", label: t("Red"), class: { base: "bg-red-500" } },
  { value: "orange", label: t("Orange"), class: { base: "bg-orange-500" } },
  { value: "amber", label: t("Amber"), class: { base: "bg-amber-500" } },
  { value: "emerald", label: t("Emerald"), class: { base: "bg-emerald-500" } },
]);
