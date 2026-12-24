"use client";

import { Icon } from "@iconify/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AppIcon } from "@/components/brand";
import { NotificationSettings } from "@/components/notifications/notification-settings";
import { Sidebar, useSidebar } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { APP_NAME } from "@/constants/brand";
import { CHANNEL_PLATFORM } from "@/constants/platforms";
import { useChatCounts } from "@/services/inbox";
import { useChannel } from "@/stores/channel";
import { cn } from "@/utils/classname";
import {
  CHANNEL_AREAS,
  INBOX_AREA,
  SETTINGS_AREA,
  WORKSPACE_AREAS,
  findNav,
  type TNavArea,
} from "../_constants/nav";
import { AccountMenu } from "./account-menu";

type TWaiting = { unread: number; escalated: number };
const NOTHING: TWaiting = { unread: 0, escalated: 0 };

/**
 * What an area has waiting: red for chats the AI handed over, saffron for
 * unread ones. One number at a time, the more urgent one.
 */
function WaitingCount({
  waiting,
  className,
}: {
  waiting: TWaiting;
  className?: string;
}) {
  const urgent = waiting.escalated > 0;
  const count = urgent ? waiting.escalated : waiting.unread;
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums",
        urgent
          ? "bg-destructive text-destructive-foreground"
          : "bg-brand text-brand-foreground",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only">{urgent ? " escalated" : " unread"}</span>
    </span>
  );
}

const waitingText = ({ unread, escalated }: TWaiting) =>
  [escalated > 0 && `${escalated} escalated`, unread > 0 && `${unread} unread`]
    .filter(Boolean)
    .map((part) => ` · ${part}`)
    .join("");

const RAIL_BUTTON_CLASS =
  "relative grid size-9 shrink-0 place-items-center rounded-lg text-subtle-foreground transition-[color,background-color,box-shadow] duration-(--duration-fast) hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring/70 focus-visible:outline-none";

function RailLink({
  area,
  active,
  waiting = NOTHING,
}: {
  area: TNavArea;
  active: boolean;
  waiting?: TWaiting;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={area.items[0].url}
          aria-label={area.title}
          aria-current={active ? "true" : undefined}
          className={cn(
            RAIL_BUTTON_CLASS,
            active &&
              "bg-background text-foreground shadow-lift hover:bg-background before:bg-foreground before:absolute before:inset-y-2.5 before:-left-2 before:w-[3px] before:rounded-r-full",
          )}
        >
          <Icon icon={area.icon} className="size-[1.125rem]" aria-hidden />
          <WaitingCount
            waiting={waiting}
            className="ring-rail absolute -top-0.5 -right-0.5 ring-2"
          />
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right">
        {area.title}
        {waitingText(waiting)}
      </TooltipContent>
    </Tooltip>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const channel = useChannel((s) => s.channel);
  const setChannel = useChannel((s) => s.setChannel);
  const { data: counts } = useChatCounts();
  const waitingIn = (area: TNavArea): TWaiting => {
    if (!counts) return NOTHING;
    if (area.channel) return counts.platforms[CHANNEL_PLATFORM[area.channel]];
    if (area.id !== INBOX_AREA.id) return NOTHING;
    return Object.values(counts.platforms).reduce((sum, platform) => ({
      unread: sum.unread + platform.unread,
      escalated: sum.escalated + platform.escalated,
    }));
  };
  const current = findNav(pathname);
  // On a phone the panel is always there; off the map it lists the last channel.
  const panel =
    current?.area ?? CHANNEL_AREAS.find((a) => a.channel === channel)!;

  // Pages outside a channel (Accounts) open on the one last visited.
  const visited = current?.area.channel;
  useEffect(() => {
    if (visited) setChannel(visited);
  }, [visited, setChannel]);

  // Closes the sheet on a phone once a page has been picked.
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

  return (
    <Sidebar collapsible="icon" className="overflow-hidden border-none!">
      <div className="flex h-full">
        <nav
          aria-label="Areas"
          className="bg-rail custom-scrollbar flex w-13 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r py-2.5"
        >
          <Link
            href="/inbox"
            aria-label={`${APP_NAME}, go to the inbox`}
            className="focus-visible:ring-sidebar-ring/70 mb-1.5 rounded-[9px] focus-visible:ring-2 focus-visible:outline-none"
          >
            <AppIcon size={32} />
          </Link>
          {[INBOX_AREA, ...CHANNEL_AREAS].map((area) => (
            <RailLink
              key={area.id}
              area={area}
              active={area.id === current?.area.id}
              waiting={waitingIn(area)}
            />
          ))}
          <span className="bg-input my-1 h-px w-5 shrink-0" />
          {WORKSPACE_AREAS.map((area) => (
            <RailLink
              key={area.id}
              area={area}
              active={area.id === current?.area.id}
            />
          ))}
          <span className="min-h-2 flex-1" />
          <NotificationSettings>
            <button
              type="button"
              aria-label="Notifications"
              title="Notifications"
              className={RAIL_BUTTON_CLASS}
            >
              <Icon icon="lucide:bell" className="size-[1.125rem]" />
            </button>
          </NotificationSettings>
          <RailLink
            area={SETTINGS_AREA}
            active={current?.area.id === SETTINGS_AREA.id}
          />
          <AccountMenu />
        </nav>

        <nav
          aria-label={panel.title}
          className="bg-sidebar flex min-w-0 flex-1 flex-col border-r group-data-[collapsible=icon]:hidden"
        >
          <p className="flex h-12 shrink-0 items-center px-4 text-sm font-semibold">
            {panel.title}
          </p>
          <ul className="flex flex-col gap-px px-2">
            {panel.items.map((item) => {
              const active = item.url === current?.item.url;
              return (
                <li key={item.url}>
                  <Link
                    href={item.url}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "focus-visible:ring-sidebar-ring/70 flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
                      active
                        ? "bg-sidebar-accent font-medium"
                        : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                    )}
                  >
                    <Icon
                      icon={item.icon}
                      className="size-4 shrink-0"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {item.title}
                    </span>
                    {panel.channel && item.title === "Inbox" ? (
                      <WaitingCount waiting={waitingIn(panel)} />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </Sidebar>
  );
}
