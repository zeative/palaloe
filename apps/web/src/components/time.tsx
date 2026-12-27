import {
  formatAgo,
  formatDate,
  formatDateTime,
  formatExact,
} from "@/utils/format";
import { cn } from "@/utils/classname";

const FORMAT = {
  ago: formatAgo,
  date: formatDate,
  datetime: formatDateTime,
} as const;

/** A moment, short in the line and in full on hover. */
export function Time({
  value,
  as = "ago",
  empty = "—",
  className,
}: {
  value: string | null | undefined;
  as?: keyof typeof FORMAT;
  /** Instead of a date that is not there. */
  empty?: string;
  className?: string;
}) {
  if (!value) return <span className="text-subtle-foreground">{empty}</span>;
  return (
    <time
      dateTime={value}
      title={formatExact(value)}
      className={cn("whitespace-nowrap tabular-nums", className)}
      // "3m ago" is another word a moment later: the server may be behind.
      suppressHydrationWarning
    >
      {FORMAT[as](value)}
    </time>
  );
}
