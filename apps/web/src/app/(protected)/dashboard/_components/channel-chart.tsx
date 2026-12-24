import { Icon } from "@iconify/react";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import type { DashboardOverview } from "../_api";

/**
 * Chats per channel, longest bar first. One colour: the logo and the name say
 * which channel it is, the length says how much.
 */
export default function ChannelChart({
  data,
}: {
  data: DashboardOverview["platforms"];
}) {
  const rows = [...data].sort((a, b) => b.count - a.count);
  const most = rows[0]?.count ?? 0;
  return (
    <ul className="flex flex-col gap-4">
      {rows.map(({ platform, count, share }) => {
        const meta = PLATFORM_META[platform as TPlatform];
        return (
          <li key={platform} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-sm">
              {meta ? (
                <Icon
                  icon={meta.logo}
                  className="size-4 shrink-0"
                  aria-hidden
                />
              ) : null}
              <span className="flex-1 truncate">{meta?.label ?? platform}</span>
              <span className="font-medium tabular-nums">{count}</span>
              <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">
                {share}%
              </span>
            </div>
            <span
              className="bg-muted h-2 overflow-hidden rounded-sm"
              aria-hidden
            >
              <span
                className="bg-foreground/80 block h-full rounded-r-sm"
                style={{ width: `${most ? (count / most) * 100 : 0}%` }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
