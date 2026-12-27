import { Icon } from "@/components/icon";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/classname";
import { RollingNumber } from "./rolling-number";

type StatCardProps = {
  label: string;
  value: number;
  /** Changing it (e.g. the selected period) rolls the number without a "+N" chip. */
  resetKey?: string;
  icon: string;
  hint?: string;
  badge?: string;
  tone?: "default" | "attention";
  loading?: boolean;
};

// The one KPI tile for analytics pages: label, number, one line of context.
export function StatCard({
  label,
  value,
  resetKey,
  icon,
  hint,
  badge,
  tone = "default",
  loading,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "bg-card flex flex-col gap-3 rounded-xl border p-4",
        tone === "attention" && "border-destructive/30 bg-destructive/4",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-sm font-medium">
          {label}
        </span>
        <Icon
          icon={icon}
          className={cn(
            "text-muted-foreground size-4 shrink-0",
            tone === "attention" && "text-destructive",
          )}
          aria-hidden
        />
      </div>
      {loading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-3.5 w-32" />
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline gap-2">
            <RollingNumber
              value={value}
              resetKey={resetKey}
              className="font-display text-[1.625rem] leading-8 font-bold tracking-[-0.025em]"
            />
            {badge ? (
              <span className="text-muted-foreground text-sm font-medium tabular-nums">
                {badge}
              </span>
            ) : null}
          </div>
          {hint ? (
            <span className="text-muted-foreground text-xs">{hint}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}
