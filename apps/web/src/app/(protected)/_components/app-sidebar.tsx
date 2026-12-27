"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AppMark } from "@/components/app-mark";
import { shortCount } from "@/components/github-star";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { NotificationSettings } from "@/components/notifications/notification-settings";
import { Sidebar, useSidebar } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { REPOSITORY } from "@/constants/brand";
import { CHANNEL_PLATFORM } from "@/constants/platforms";
import { useAddedChannels } from "@/services/channels";
import { useChatCounts } from "@/services/inbox";
import {
  GUIDE_STEPS,
  stepsDone,
  useGuide,
  useOnboarding,
} from "@/services/onboarding";
import { useChannel } from "@/stores/channel";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";
import {
  ACCOUNTS_ITEM,
  CHANNEL_AREAS,
  GUIDE_AREA,
  INBOX_AREA,
  SETTINGS_AREA,
  WORKSPACE_AREAS,
  findNav,
  type TNavArea,
} from "../_constants/nav";
import { AccountMenu } from "./account-menu";
import { AiTree, PanelLink, SendTree } from "./panel-tree";

const IN_GROUPS = new Set(["Campaigns", "Templates"]);

type TWaiting = { unread: number; escalated: number };
const NOTHING: TWaiting = { unread: 0, escalated: 0 };

/** Red for chats the AI handed over, saffron for unread ones. */
const waitingLook = (waiting: TWaiting) =>
  waiting.escalated > 0
    ? "bg-destructive text-destructive-foreground"
    : "bg-brand text-brand-foreground";

/** How many are waiting. One number at a time, the more urgent one. */
function WaitingCount({
  waiting,
  className,
}: {
  waiting: TWaiting;
  className?: string;
}) {
  const count = waiting.escalated || waiting.unread;
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums",
        waitingLook(waiting),
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only">
        {waiting.escalated > 0 ? " escalated" : " unread"}
      </span>
    </span>
  );
}

const waitingText = ({ unread, escalated }: TWaiting) =>
  [escalated > 0 && `${escalated} escalated`, unread > 0 && `${unread} unread`]
    .filter(Boolean)
    .map((part) => ` · ${part}`)
    .join("");

const RAIL_BUTTON_CLASS =
  "relative grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-[color,background-color,box-shadow] duration-(--duration-fast) hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring/50 focus-visible:outline-none";

function RailLink({
  area,
  active,
  waiting = NOTHING,
  note = "",
}: {
  area: TNavArea;
  active: boolean;
  waiting?: TWaiting;
  /** After the name in the tooltip. */
  note?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          prefetch={false}
          href={area.items[0].url}
          aria-label={area.title}
          aria-current={active ? "true" : undefined}
          className={cn(
            RAIL_BUTTON_CLASS,
            active &&
              "bg-background text-foreground shadow-lift hover:bg-background dark:bg-sidebar-accent",
          )}
        >
          <Icon
            icon={active ? area.iconOn : area.icon}
            className="size-5"
            aria-hidden
          />
          {area.id === INBOX_AREA.id ? (
            <WaitingCount
              waiting={waiting}
              className="ring-rail absolute -top-1 -right-1 ring-2"
            />
          ) : waiting.escalated || waiting.unread ? (
            // Which channel it is: how many is on the inbox and in the tooltip.
            <span
              aria-hidden
              className={cn(
                "ring-rail absolute top-1 right-1 size-2 rounded-full ring-2",
                waitingLook(waiting),
              )}
            />
          ) : null}
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right">
        {area.title}
        {waitingText(waiting)}
        {note}
      </TooltipContent>
    </Tooltip>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const { setOpenMobile, toggleSidebar } = useSidebar();
  const { name, stars } = useSite();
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
  const { data: onboarding } = useOnboarding();
  const guideHidden = useGuide((s) => s.hidden);
  const done = onboarding ? stepsDone(onboarding) : GUIDE_STEPS.length;
  const showGuide = done < GUIDE_STEPS.length && !guideHidden;
  const onGuide = current?.area.id === GUIDE_AREA.id;
  // Only what someone added, and the one that is open whatever it is.
  const added = useAddedChannels();
  const channels = CHANNEL_AREAS.filter(
    (area) =>
      added.includes(area.channel!) || area.channel === current?.area.channel,
  );
  const pickChannel = useAddChannel((s) => s.pick);
  // On a phone the panel is always there; off the map it lists the last channel.
  const panel =
    current?.area ??
    channels.find((area) => area.channel === channel) ??
    INBOX_AREA;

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
          className="bg-rail custom-scrollbar flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto pt-3.5 pb-3"
        >
          <Link
            prefetch={false}
            href="/inbox"
            aria-label={`${name}, go to the inbox`}
            className="focus-visible:ring-sidebar-ring/50 mb-2.5 max-w-10 shrink-0 rounded-[9px] focus-visible:ring-2 focus-visible:outline-none"
          >
            <AppMark size={32} className="max-w-10!" />
          </Link>
          {[INBOX_AREA, ...channels].map((area) => (
            <RailLink
              key={area.id}
              area={area}
              active={area.id === current?.area.id}
              waiting={waitingIn(area)}
            />
          ))}
          {added.length < CHANNEL_AREAS.length ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Add a channel"
                  onClick={() => {
                    setOpenMobile(false);
                    pickChannel();
                  }}
                  className={RAIL_BUTTON_CLASS}
                >
                  <Icon
                    icon="solar:add-circle-linear"
                    className="size-5"
                    aria-hidden
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Add a channel</TooltipContent>
            </Tooltip>
          ) : null}
          <span className="bg-input my-1.5 h-px w-4 shrink-0" />
          {WORKSPACE_AREAS.map((area) => (
            <RailLink
              key={area.id}
              area={area}
              active={area.id === current?.area.id}
            />
          ))}
          <span className="min-h-2 flex-1" />
          {showGuide ? (
            <RailLink
              area={GUIDE_AREA}
              active={onGuide}
              note={` · ${done} of ${GUIDE_STEPS.length} done`}
            />
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <a
                href={REPOSITORY}
                target="_blank"
                rel="noreferrer"
                aria-label="Open source on GitHub"
                className={RAIL_BUTTON_CLASS}
              >
                <Icon
                  icon="tabler:brand-github"
                  className="size-5"
                  aria-hidden
                />
              </a>
            </TooltipTrigger>
            <TooltipContent side="right">
              Open source on GitHub
              {stars === null ? "" : ` · ${shortCount(stars)} stars`}
            </TooltipContent>
          </Tooltip>
          <NotificationSettings>
            <button
              type="button"
              aria-label="Notifications"
              title="Notifications"
              className={RAIL_BUTTON_CLASS}
            >
              <Icon icon="solar:bell-linear" className="size-5" />
            </button>
          </NotificationSettings>
          <RailLink
            area={SETTINGS_AREA}
            active={
              current?.area.id === SETTINGS_AREA.id || (onGuide && !showGuide)
            }
          />
          <AccountMenu />
        </nav>

        <nav
          aria-label={panel.title}
          className="group/panel bg-sidebar flex min-w-0 flex-1 flex-col pt-2 group-data-[collapsible=icon]:hidden"
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 pr-3 pl-3">
            <p className="truncate text-sm font-semibold">{panel.title}</p>
            <button
              type="button"
              aria-label="Close the side panel"
              title="Close the side panel"
              onClick={toggleSidebar}
              className="text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-sidebar-ring/50 grid size-7 shrink-0 place-items-center rounded-md transition-[color,background-color,opacity] duration-(--duration-fast) focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none md:opacity-0 md:group-hover/panel:opacity-100"
            >
              <Icon
                icon="solar:panel-left-close-linear"
                className="size-4"
                aria-hidden
              />
            </button>
          </div>
          <div className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto pr-3 pb-4 pl-1">
            {panel.id === "ai" ? (
              <AiTree />
            ) : (
              <ul className="flex flex-col gap-px">
                {panel.items
                  // Campaigns and templates list what is on them, below.
                  .filter(({ title }) => !IN_GROUPS.has(title))
                  .concat(panel.channel ? ACCOUNTS_ITEM : [])
                  .map((item) => {
                    const active = item.url === current?.item.url;
                    return (
                      <PanelLink
                        key={item.url}
                        href={item.url}
                        active={active}
                        label={item.title}
                        glyph={
                          <Icon
                            icon={active ? item.iconOn : item.icon}
                            className="size-[1.125rem]"
                            aria-hidden
                          />
                        }
                        note={
                          panel.channel && item.title === "Inbox" ? (
                            <WaitingCount waiting={waitingIn(panel)} />
                          ) : null
                        }
                      />
                    );
                  })}
              </ul>
            )}
            {panel.channel === "whatsapp" || panel.channel === "instagram" ? (
              <SendTree channel={panel.channel} />
            ) : null}
          </div>
        </nav>
      </div>
    </Sidebar>
  );
}
