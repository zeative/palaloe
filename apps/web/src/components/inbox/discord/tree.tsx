"use client";

import {
  type TDiscordChannel,
  type TDiscordRoom,
  type TDiscordServer,
  holdsPosts,
} from "@palaloe/contracts";
import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import type { useDiscordTree } from "@/services/discord";
import { cn } from "@/utils/classname";
import { UnreadCount } from "../conversation-row";
import { RoomGlyph } from "./room";
import { ServerSwitch, type TServerPick, serverShown } from "./server-switch";

/** Folded categories, and the server on screen for each bot. Kept in this browser. */
const useFolds = create<{
  folded: Record<string, boolean>;
  turn: (id: string) => void;
  servers: Record<string, TServerPick>;
  show: (accountId: string, pick: TServerPick) => void;
}>()(
  persist(
    (set) => ({
      servers: {},
      show: (accountId, pick) =>
        set(({ servers }) => ({ servers: { ...servers, [accountId]: pick } })),
      folded: {},
      turn: (id) =>
        set(({ folded }) => ({ folded: { ...folded, [id]: !folded[id] } })),
    }),
    { name: "palaloe.discord-folds" },
  ),
);

/** So many threads under a channel; those with something new are always there. */
const THREADS = 4;

type TPick = {
  /** The channel, thread or forum that is open. */
  openId: string | null;
  onOpen: (room: TDiscordRoom) => void;
};

function Row({
  room,
  isInside = false,
  openId,
  onOpen,
}: TPick & { room: TDiscordRoom; isInside?: boolean }) {
  const isOpen = room.id === openId;
  const isNew = room.unread > 0;
  return (
    <button
      type="button"
      title={room.topic ?? undefined}
      aria-current={isOpen ? "true" : undefined}
      onClick={() => onOpen(room)}
      className={cn(
        "focus-visible:ring-sidebar-ring/50 active:bg-sidebar-accent flex w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left transition-[background-color,box-shadow,color] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
        isInside
          ? "h-7 text-[0.8125rem] max-md:h-10 max-md:text-[0.9375rem]"
          : "h-8 text-sm max-md:h-11 max-md:text-base",
        isOpen
          ? "bg-background text-foreground shadow-lift dark:bg-sidebar-accent font-medium"
          : cn(
              "hover:bg-sidebar-accent/60 hover:text-foreground",
              isNew
                ? "text-foreground font-semibold"
                : // What is in a category stands out from its name.
                  "text-foreground/80",
            ),
      )}
    >
      {isInside ? null : (
        <RoomGlyph
          kind={room.kind}
          className={cn(
            "size-4 shrink-0 max-md:size-5",
            !isOpen && !isNew && "text-subtle-foreground",
          )}
        />
      )}
      <span className="min-w-0 flex-1 truncate">{room.name}</span>
      <UnreadCount count={room.unread} className="shrink-0" />
    </button>
  );
}

function Channel({
  channel,
  isNarrowed,
  ...pick
}: TPick & { channel: TDiscordChannel; isNarrowed: boolean }) {
  const shown = channel.threads.filter(
    (thread, i) =>
      isNarrowed ||
      i < THREADS ||
      thread.unread > 0 ||
      thread.id === pick.openId,
  );
  return (
    <li>
      <Row room={channel} {...pick} />
      {shown.length > 0 ? (
        // A line down from the channel, as its threads hang on it.
        <ul className="border-foreground/12 mt-px mb-1 ml-4 flex flex-col gap-px border-l pl-2">
          {shown.map((thread) => (
            <li key={thread.id}>
              <Row room={thread} isInside {...pick} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

const unreadIn = (channels: TDiscordChannel[]) =>
  channels.reduce(
    (sum, { unread, threads }) =>
      threads.reduce((all, thread) => all + thread.unread, sum + unread),
    0,
  );
const unreadOf = ({ categories }: TDiscordServer) =>
  categories.reduce((sum, { channels }) => sum + unreadIn(channels), 0);
export const unreadInServers = (servers: TDiscordServer[] = []) =>
  servers.reduce((sum, server) => sum + unreadOf(server), 0);

/** What fits the search, and "Only unread": a channel stays for its threads. */
function narrowed(
  servers: TDiscordServer[],
  search: string,
  unread: boolean,
): TDiscordServer[] {
  const asked = search.trim().replace(/^#/, "").toLowerCase();
  if (!asked && !unread) return servers;
  const fits = (room: TDiscordRoom) =>
    (!asked || room.name.toLowerCase().includes(asked)) &&
    (!unread || room.unread > 0);
  return servers.flatMap((server) => {
    const categories = server.categories.flatMap((category) => {
      const channels = category.channels.flatMap((channel) => {
        const threads = channel.threads.filter(fits);
        return fits(channel) || threads.length > 0
          ? [{ ...channel, threads }]
          : [];
      });
      return channels.length > 0 ? [{ ...category, channels }] : [];
    });
    return categories.length > 0 ? [{ ...server, categories }] : [];
  });
}

/** A bot's servers the way Discord lists them, one at a time; a search looks in all. */
export function DiscordTree({
  accountId,
  tree: { data, isError, refetch },
  search,
  unread,
  ...pick
}: TPick & {
  accountId: string;
  tree: ReturnType<typeof useDiscordTree>;
  search: string;
  unread: boolean;
}) {
  const { folded, turn, servers: picks, show } = useFolds();
  const current = serverShown(
    data?.servers ?? [],
    pick.openId,
    picks[accountId],
  );
  // Kept, for what is opened next may be in no list: an old post of a forum.
  const currentId = current?.id;
  useEffect(() => {
    if (currentId && currentId !== useFolds.getState().servers[accountId]?.id)
      show(accountId, { id: currentId, at: pick.openId });
  }, [accountId, currentId, pick.openId, show]);
  if (isError && !data)
    return (
      <ErrorState
        title={t("Couldn't load the channels")}
        onRetry={() => void refetch()}
        className="px-6 py-10"
      />
    );
  if (!data || (!data.isReady && data.servers.length === 0))
    return (
      <div
        aria-busy="true"
        aria-label={t("Loading channels")}
        className="flex flex-col gap-3 px-2 py-2"
      >
        {[70, 45, 55, 40, 60, 50, 35].map((width, i) => (
          <Skeleton key={i} className="h-4" style={{ width: `${width}%` }} />
        ))}
      </div>
    );
  const isNarrowed = search.trim() !== "" || unread;
  // The one that was on screen comes first among those that have what is asked for.
  const servers = isNarrowed
    ? narrowed(data.servers, search, unread).toSorted(
        (a, b) => Number(b.id === current?.id) - Number(a.id === current?.id),
      )
    : current
      ? [current]
      : [];
  if (servers.length === 0)
    return (
      <EmptyState
        icon={
          <Icon
            icon={
              isNarrowed && !search.trim()
                ? "solar:check-read-bold-duotone"
                : "solar:hashtag-chat-bold-duotone"
            }
            aria-hidden
          />
        }
        title={
          search.trim()
            ? t("No channel found")
            : unread
              ? t("All caught up")
              : t("The bot is in no server yet")
        }
        className="px-6 py-10"
      />
    );

  return servers.map((server) => (
    <section key={server.id} aria-label={server.name} className="pb-3">
      {/* Stays while its channels go by. */}
      <div className="bg-sidebar sticky top-0 z-10">
        <ServerSwitch
          servers={isNarrowed ? [server] : data.servers}
          current={server}
          unreadOf={unreadOf}
          onPick={(id) => show(accountId, { id, at: pick.openId })}
        />
      </div>
      {server.categories.map(({ id, name, channels }) => {
        const isShut = !isNarrowed && !!name && !!folded[id];
        return (
          <section key={id} aria-label={name ?? undefined}>
            {name ? (
              <button
                type="button"
                aria-expanded={!isShut}
                onClick={() => turn(id)}
                className="group/category text-subtle-foreground hover:text-foreground focus-visible:ring-sidebar-ring/50 text-2xs mt-4 mb-0.5 flex h-6 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none max-md:mt-5 max-md:h-8 max-md:text-xs"
              >
                <span className="max-w-[80%] min-w-0 truncate">{name}</span>
                {/* A label over what follows, and no line among the others. */}
                <span
                  className="bg-foreground/10 h-px min-w-3 flex-1"
                  aria-hidden
                />
                {isShut ? <UnreadCount count={unreadIn(channels)} /> : null}
                <Chevron isFolded={isShut} />
              </button>
            ) : null}
            {isShut ? null : (
              <ul className="flex flex-col gap-px">
                {channels.map((channel) => (
                  <Channel
                    key={channel.id}
                    channel={channel}
                    isNarrowed={isNarrowed}
                    {...pick}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </section>
  ));
}

const Chevron = ({ isFolded }: { isFolded: boolean }) => (
  <Icon
    icon="solar:alt-arrow-down-linear"
    className={cn(
      "text-subtle-foreground size-3.5 shrink-0 transition-[rotate,opacity] duration-(--duration-fast)",
      isFolded
        ? "-rotate-90"
        : "opacity-0 group-hover/category:opacity-100 pointer-coarse:opacity-100",
    )}
    aria-hidden
  />
);

/** Whether a press on it opens its posts, and no chat. */
export const isForum = ({ kind }: TDiscordRoom) => holdsPosts(kind);
