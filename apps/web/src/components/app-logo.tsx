import { Icon } from "@/components/icon";
import { cn } from "@/utils/classname";

/**
 * By where it goes back to, which it cannot make up; what it calls itself, it can.
 * In ink, like a provider's.
 */
const LOGO: [match: RegExp, icon: string][] = [
  [/(^|\.)claude\.(ai|com)$/, "simple-icons:claude"],
  [/(^|\.)(chatgpt|openai)\.com$/, "simple-icons:openai"],
  [/^cursor$|(^|\.)cursor\.com$/, "simple-icons:cursor"],
  [/^localhost$/, "solar:laptop-linear"],
];

/** The mark of an AI app that wants in, or is. */
export function AppLogo({
  host,
  className,
}: {
  host: string;
  className?: string;
}) {
  const [, icon = "solar:link-minimalistic-2-linear"] =
    LOGO.find(([match]) => match.test(host)) ?? [];
  return <Icon icon={icon} className={cn("shrink-0", className)} aria-hidden />;
}
