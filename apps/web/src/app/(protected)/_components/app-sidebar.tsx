"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AppMark } from "@/components/app-mark";
import { useFind } from "@/components/find";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { Badge } from "@/components/ui/badge";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Sidebar, useSidebar } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { inWords, t } from "@/i18n";
import { useAddedChannels } from "@/services/channels";
import { useUpdates } from "@/services/updates";
import { useMay } from "@/stores/auth";
import { useChannel } from "@/stores/channel";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";
import {
  CHANNEL_AREAS,
  GUIDE_AREA,
  INBOX_AREA,
  SETTINGS_AREA,
  WORKSPACE_AREAS,
  findNav,
  firstPage,
  groupsOf,
  isOpen,
  openArea,
  openAreas,
  type TNavArea,
} from "../_constants/nav";
import { AccountMenu } from "./account-menu";
import { AreaPages } from "./area-pages";
import { byPlatform, useChannelEntries } from "./channel-entries";
import { AiTree, PanelLink, Segment, SendTree } from "./panel-tree";
import { RAIL_BUTTON, RAIL_HERE, SOFT_LOGO } from "./rail-look";
import { RailPlatform } from "./rail-platform";
import {
  NOTHING,
  type TWaiting,
  WaitingCount,
  WaitingDot,
  useWaiting,
} from "./waiting";

const IN_GROUPS = inWords(() => new Set([t("Campaigns"), t("Templates")]));

const waitingText = ({ unread, escalated }: TWaiting, isTasks: boolean) =>
  [
    escalated > 0 &&
      (isTasks
        ? t("{n} late", { n: escalated })
        : t("{n} escalated", { n: escalated })),
    unread > 0 &&
      (isTasks
        ? t("{n} today", { n: unread })
        : t("{n} unread", { n: unread })),
  ]
    .filter(Boolean)
    .map((part) => ` · ${part}`)
    .join("");

function RailLink({
  area,
  href = area.items[0].url,
  title = area.title,
  address,
  isOff = false,
  active,
  waiting = NOTHING,
  note = "",
}: {
  area: TNavArea;
  href?: string;
  title?: string;
  address?: string;
  /** Nothing goes in or out of it now: paler. */
  isOff?: boolean;
  active: boolean;
  waiting?: TWaiting;
  /** After the name in the tooltip. */
  note?: string;
}) {
  const name = [title, address, isOff && t("not connected")]
    .filter(Boolean)
    .join(" · ");
  const link = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          prefetch={false}
          href={href}
          aria-label={name}
          aria-current={active ? "true" : undefined}
          className={cn(RAIL_BUTTON, "group/rail", active && RAIL_HERE)}
        >
          <Icon
            icon={active ? area.iconOn : area.icon}
            className={cn(
              "size-5",
              area.channel && "transition-[opacity,filter]",
              area.channel && !active && !isOff && SOFT_LOGO,
              isOff && "opacity-40 grayscale",
            )}
            aria-hidden
          />
          {area.id === INBOX_AREA().id ? (
            <WaitingCount
              waiting={waiting}
              className="ring-rail absolute -top-1 -right-1 ring-2"
            />
          ) : (
            <WaitingDot waiting={waiting} />
          )}
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right">
        {name}
        {area.id === SETTINGS_AREA().id
          ? null
          : waitingText(waiting, area.id === "tasks")}
        {note}
      </TooltipContent>
    </Tooltip>
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <span className="contents">{link}</span>
      </ContextMenuTrigger>
      <ContextMenuContent className="max-h-(--radix-context-menu-content-available-height) w-52 overflow-y-auto">
        <AreaPages area={area} first={href} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

function FindButton() {
  const setOpen = useFind((s) => s.setOpen);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={t("Find a page or a setting")}
          aria-keyshortcuts="Meta+K Control+K"
          onClick={() => setOpen(true)}
          className={RAIL_BUTTON}
        >
          <Icon icon="solar:magnifier-linear" className="size-5" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {t("Find a setting")} · {isMac() ? "⌘K" : "Ctrl K"}
      </TooltipContent>
    </Tooltip>
  );
}
/** Read when the tooltip is drawn, which a server never does. */
const isMac = () =>
  typeof navigator !== "undefined" && /Mac|iP/.test(navigator.platform);

export function AppSidebar() {
  const pathname = usePathname();
  const { toggleSidebar } = useSidebar();
  const { name } = useSite();
  const channel = useChannel((s) => s.channel);
  const setChannel = useChannel((s) => s.setChannel);
  const waitingIn = useWaiting();
  const may = useMay();
  const current = findNav(pathname);
  const { data: updates } = useUpdates();
  // Only what someone added, and the one that is open whatever it is.
  const added = useAddedChannels();
  const platforms = byPlatform(useChannelEntries()).filter(({ area }) =>
    openArea(area, may),
  );
  const pickChannel = useAddChannel((s) => s.pick);
  // Off the map it lists the last channel.
  const panel =
    current?.area ??
    CHANNEL_AREAS().find(
      (area) => area.channel === channel && added.includes(channel),
    ) ??
    INBOX_AREA();

  // Pages outside a channel (Accounts) open on the one last visited.
  const visited = current?.area.channel;
  useEffect(() => {
    if (visited) setChannel(visited);
  }, [visited, setChannel]);

  return (
    <Sidebar collapsible="icon" className="overflow-hidden border-none!">
      <div className="flex h-full">
        <nav
          aria-label={t("Areas")}
          className="bg-rail low:gap-px low:pt-2.5 low:pb-2 flex w-14 shrink-0 flex-col items-center gap-1 pt-3.5 pb-3"
        >
          <Link
            prefetch={false}
            href={firstPage(may)}
            aria-label={t("{name}, go to the first page", { name })}
            className="focus-visible:ring-sidebar-ring/50 mb-1 max-w-10 shrink-0 rounded-[9px] focus-visible:ring-2 focus-visible:outline-none"
          >
            <AppMark size={32} className="max-w-10!" />
          </Link>
          {/* Only this scrolls, in a window too low for all of it. */}
          <div className="custom-scrollbar fade-edges low:gap-px flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto pt-1.5">
            {may("inbox") ? (
              <RailLink
                area={INBOX_AREA()}
                active={current?.area.id === INBOX_AREA().id}
                waiting={waitingIn(INBOX_AREA())}
              />
            ) : null}
            {platforms.map(({ area, entries }) => {
              const own = openArea(area, may)!;
              // Without its inbox, the first page the role does open.
              if (!may("inbox"))
                return (
                  <RailLink
                    key={area.id}
                    area={own}
                    active={entries[0].active}
                  />
                );
              const [{ href, title, address, isOff, active }] = entries;
              return entries.length > 1 ? (
                <RailPlatform key={area.id} area={own} entries={entries} />
              ) : (
                <RailLink
                  key={area.id}
                  area={own}
                  waiting={waitingIn(area)}
                  {...{ href, title, address, isOff, active }}
                />
              );
            })}
            {added.length < CHANNEL_AREAS().length &&
            may("connections", "edit") ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={t("Add a channel")}
                    onClick={pickChannel}
                    className={RAIL_BUTTON}
                  >
                    <Icon
                      icon="solar:add-circle-linear"
                      className="size-5"
                      aria-hidden
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {t("Add a channel")}
                </TooltipContent>
              </Tooltip>
            ) : null}
            <span className="bg-input low:my-0.5 my-1.5 h-px w-4 shrink-0" />
            {openAreas(WORKSPACE_AREAS(), may).map((area) => (
              <RailLink
                key={area.id}
                area={area}
                active={area.id === current?.area.id}
                waiting={waitingIn(area)}
              />
            ))}
          </div>
          <div className="low:gap-px flex shrink-0 flex-col items-center gap-1 pt-1">
            <FindButton />
            <RailLink
              area={openAreas([SETTINGS_AREA()], may)[0]}
              // Something is out: which version is on its page.
              waiting={updates?.isNew ? { unread: 1, escalated: 0 } : NOTHING}
              note={
                updates?.isNew
                  ? " " + t("· {version} is out", { version: updates.latest })
                  : ""
              }
              active={
                current?.area.id === SETTINGS_AREA().id ||
                current?.area.id === GUIDE_AREA().id
              }
            />
            <AccountMenu />
          </div>
        </nav>

        <nav
          aria-label={panel.title}
          className="group/panel bg-sidebar flex min-w-0 flex-1 flex-col pt-2 group-data-[collapsible=icon]:hidden"
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 pr-3 pl-3">
            <p className="truncate text-sm font-semibold">{panel.title}</p>
            <button
              type="button"
              aria-label={t("Close the side panel")}
              title={t("Close the side panel")}
              onClick={toggleSidebar}
              className="text-subtle-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-sidebar-ring/50 grid size-7 shrink-0 place-items-center rounded-md opacity-0 transition-[color,background-color,opacity] duration-(--duration-fast) group-hover/panel:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none"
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
              groupsOf(
                panel.items
                  // Campaigns and templates list what is on them, below.
                  .filter(({ title }) => !IN_GROUPS().has(title))
                  .filter((item) => isOpen(item, may)),
              ).map(({ name: group, items }) => (
                <Segment key={group ?? ""} name={group}>
                  <ul className="flex flex-col gap-px">
                    {items.map((item) => {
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
                            panel.channel && item.title === t("Inbox") ? (
                              <WaitingCount waiting={waitingIn(panel)} />
                            ) : item.url === "/updates" && updates?.isNew ? (
                              <Badge variant="brand">{updates.latest}</Badge>
                            ) : null
                          }
                        />
                      );
                    })}
                  </ul>
                </Segment>
              ))
            )}
            {may("campaigns") &&
            (panel.channel === "whatsapp" || panel.channel === "instagram") ? (
              <SendTree channel={panel.channel} />
            ) : null}
          </div>
        </nav>
      </div>
    </Sidebar>
  );
}
