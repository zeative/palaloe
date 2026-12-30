import { Skeleton } from "@/components/ui/skeleton";
import type { Mode } from "../calendar-types";
import { t } from "@/i18n";

// Fixed pattern (not random) so server and client render the same frame.
const CHIPS_PER_CELL = [
  1, 0, 2, 0, 1, 0, 0, 2, 1, 0, 0, 1, 0, 3, 0, 1, 0, 0, 2, 0, 1, 0, 2, 0, 1, 0,
  0, 1, 0, 0, 1, 0, 2, 0, 0,
];
const BLOCKS = [
  { col: 0, top: 1, h: 1 },
  { col: 1, top: 3, h: 2 },
  { col: 3, top: 0, h: 1 },
  { col: 4, top: 2, h: 1.5 },
  { col: 6, top: 5.5, h: 1 },
];

export function CalendarSkeleton({ mode }: { mode: Mode }) {
  if (mode === "month") {
    return (
      <div
        className="overflow-hidden"
        aria-busy="true"
        aria-label={t("Loading calendar")}
      >
        <div className="grid min-w-[720px] grid-cols-7 border-b">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex justify-center py-2.5">
              <Skeleton className="h-3 w-8" />
            </div>
          ))}
        </div>
        <div className="grid min-w-[720px] grid-cols-7">
          {CHIPS_PER_CELL.map((chips, i) => (
            <div
              key={i}
              className="flex min-h-28 flex-col gap-1.5 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0"
            >
              <Skeleton className="size-7 rounded-full" />
              {Array.from({ length: chips }).map((_, j) => (
                <Skeleton key={j} className="h-4 w-full" />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const columns = mode === "week" ? 7 : 1;
  return (
    <div
      className="h-[min(68svh,720px)] min-h-[420px] overflow-hidden"
      aria-busy="true"
      aria-label={t("Loading calendar")}
    >
      <div className="flex border-b py-2">
        <div className="w-14 shrink-0" />
        {Array.from({ length: columns }).map((_, i) => (
          <div key={i} className="flex flex-1 justify-center">
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="flex">
        <div className="flex w-14 shrink-0 flex-col items-end gap-[36px] pt-9 pr-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-3 w-8" />
          ))}
        </div>
        {Array.from({ length: columns }).map((_, col) => (
          <div
            key={col}
            className="relative flex-1 border-l"
            style={{ height: 480 }}
          >
            {BLOCKS.filter((b) => b.col % columns === col).map((b, i) => (
              <Skeleton
                key={i}
                className="absolute inset-x-1"
                style={{ top: b.top * 48 + 8, height: b.h * 48 - 4 }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
