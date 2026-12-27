import type { TCallLine } from "@palaloe/contracts";
import { cn } from "@/utils/classname";

/** What was said, as it was said. */
export function CallLines({
  lines,
  customer,
}: {
  lines: TCallLine[];
  customer: string;
}) {
  return (
    <ol className="flex flex-col gap-1.5 text-xs">
      {lines.map(({ who, text }, i) => (
        <li key={i} className="flex gap-2">
          <span
            className={cn(
              "w-16 shrink-0 truncate font-medium",
              who === "us" ? "text-brand-text" : "text-muted-foreground",
            )}
          >
            {who === "us" ? "AI" : customer}
          </span>
          <span className="min-w-0 flex-1">{text}</span>
        </li>
      ))}
    </ol>
  );
}
