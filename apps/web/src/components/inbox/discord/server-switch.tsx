"use client";

import type { TDiscordServer } from "@palaloe/contracts";
import { useState } from "react";
import { Icon } from "@/components/icon";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import { ContactAvatar } from "../contact-avatar";
import { UnreadCount } from "../conversation-row";

/** With fewer of them than this, looking is quicker than typing. */
const SEARCH_FROM = 8;

export type TServerPick = {
  id: string;
  /** What was open when it was picked: going somewhere else brings its server along. */
  at: string | null;
};

/** The server on screen: the one picked, or the one of what was opened since. */
export function serverShown(
  servers: readonly TDiscordServer[],
  openId: string | null,
  picked: TServerPick | undefined,
): TDiscordServer | undefined {
  const own = servers.find(({ id }) => id === picked?.id);
  if (own && picked?.at === openId) return own;
  const around = openId
    ? servers.find(({ categories }) =>
        categories.some(({ channels }) =>
          channels.some(
            ({ id, threads }) =>
              id === openId || threads.some((thread) => thread.id === openId),
          ),
        ),
      )
    : undefined;
  return around ?? own ?? servers[0];
}

const Face = ({ server }: { server: TDiscordServer }) => (
  <ContactAvatar
    name={server.name}
    src={server.icon}
    size={22}
    className="rounded-md text-[9px]!"
  />
);

/** Which server the list is of. One bot can be in dozens. */
export function ServerSwitch({
  servers,
  current,
  unreadOf,
  onPick,
}: {
  servers: readonly TDiscordServer[];
  current: TDiscordServer;
  unreadOf: (server: TDiscordServer) => number;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const bar =
    "flex h-9 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold max-md:h-11 max-md:text-base";
  if (servers.length === 1)
    return (
      <p className={bar}>
        <Face server={current} />
        <span className="min-w-0 flex-1 truncate">{current.name}</span>
      </p>
    );

  const elsewhere = servers.reduce(
    (sum, server) => (server === current ? sum : sum + unreadOf(server)),
    0,
  );
  const asked = search.trim().toLowerCase();
  const found = servers.filter(({ name }) =>
    name.toLowerCase().includes(asked),
  );
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };
  const pick = (id: string) => {
    onPick(id);
    change(false);
  };
  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("Server: {name}", { name: current.name })}
          className={cn(
            bar,
            "hover:bg-sidebar-accent/60 data-[state=open]:bg-sidebar-accent focus-visible:ring-sidebar-ring/50 transition-colors focus-visible:ring-2 focus-visible:outline-none",
          )}
        >
          <Face server={current} />
          <span className="min-w-0 flex-1 truncate">{current.name}</span>
          {/* What waits in the servers that are not on screen. */}
          <UnreadCount count={elsewhere} className="shrink-0" />
          <Icon
            icon="solar:alt-arrow-down-linear"
            className={cn(
              "text-subtle-foreground size-4 shrink-0 transition-[rotate] duration-(--duration-fast)",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-64 p-0"
      >
        {servers.length >= SEARCH_FROM ? (
          <div className="flex h-10 items-center gap-2 border-b px-3">
            <Icon
              icon="solar:magnifier-linear"
              className="text-subtle-foreground size-4 shrink-0"
              aria-hidden
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (asked && found[0]) pick(found[0].id);
              }}
              placeholder={t("Search servers")}
              aria-label={t("Search servers")}
              className="placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
        ) : null}
        <ul className="custom-scrollbar max-h-96 overflow-y-auto p-1.5">
          {found.map((server) => (
            <li key={server.id}>
              <button
                type="button"
                aria-current={server === current ? "true" : undefined}
                onClick={() => pick(server.id)}
                className="hover:bg-accent focus-visible:bg-accent touch:h-11 flex h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm focus-visible:outline-none"
              >
                <Face server={server} />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    unreadOf(server) > 0 && "font-semibold",
                  )}
                >
                  {server.name}
                </span>
                <UnreadCount count={unreadOf(server)} className="shrink-0" />
                {server === current ? (
                  <Icon
                    icon="solar:check-linear"
                    className="size-4 shrink-0"
                    aria-hidden
                  />
                ) : null}
              </button>
            </li>
          ))}
          {found.length === 0 ? (
            <li className="text-subtle-foreground px-2 py-1.5 text-sm">
              {t("No server found")}
            </li>
          ) : null}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
