"use client";

import type {
  TCrmChannel,
  TCrmConversationQueue,
  TDiscordRoom,
} from "@palaloe/contracts";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useChannelEntries } from "@/app/(protected)/_components/channel-entries";
import { CHANNEL_AREAS, isOpen } from "@/app/(protected)/_constants/nav";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PLATFORM_META, logoOf, type TPlatform } from "@/constants/platforms";
import { inWords, t } from "@/i18n";
import {
  type TChat,
  type TChatFilters,
  useChat,
  useChatCounts,
  useChats,
  useMarkRead,
  useUnreadPrivate,
} from "@/services/inbox";
import { useChannels } from "@/services/channels";
import { roomsOfTree, useDiscordTree, useOpenRoom } from "@/services/discord";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSelection } from "@/hooks/use-selection";
import { useSettled } from "@/hooks/use-settled";
import { useMay } from "@/stores/auth";
import { accountAddress } from "@/utils/account-tags";
import { cn } from "@/utils/classname";
import { ConversationCard } from "./conversation-card";
import { ChatMenu } from "./chat-menu";
import { ConversationRow } from "./conversation-row";
import { ChatsSelection } from "./chats-selection";
import { AccountOff, AccountOffBar } from "./disconnected";
import {
  ActiveFilterChips,
  type ConversationFilters,
  EMPTY_FILTERS,
  FilterSheet,
  applyConversationFilters,
  countActiveFilters,
} from "./filter-sheet";
import { compactCount, formatPeriod } from "./format";
import { useAgentName } from "./handler";
import { InboxWelcome } from "./inbox-welcome";
import { Thread } from "./thread";
import { Forum } from "./discord/forum";
import { DiscordTree, isForum, unreadInServers } from "./discord/tree";

type TTab = "all" | "rooms" | TCrmConversationQueue;
type TTabs = { value: TTab; label: string }[];
const TABS = inWords((): TTabs => [
  { value: "mine", label: t("Mine") },
  { value: "unassigned", label: t("Unassigned") },
  { value: "ai", label: "AI" },
  { value: "all", label: t("All") },
]);
/** A Discord bot is in servers, and people write to it as well: two kinds of list. */
const DISCORD_TABS = inWords((): TTabs => [
  { value: "rooms", label: t("Channels|of a Discord server") },
  { value: "all", label: t("DMs|private chats with a bot") },
  { value: "mine", label: t("Mine") },
  { value: "ai", label: "AI" },
]);

// The grid shows the latest chats, in the same order and filters as the list.
const GRID_SIZE = 6;
const ICON_BUTTON_CLASS =
  "text-muted-foreground hover:text-foreground aria-pressed:bg-sidebar-accent aria-pressed:text-foreground hover:bg-sidebar-accent relative size-7 max-md:rounded-full [&_svg]:size-[1.125rem] max-md:[&_svg]:size-6";

/** Kept in this browser. */
const useGrid = create<{ grid: boolean; setGrid: (grid: boolean) => void }>()(
  persist((set) => ({ grid: false, setGrid: (grid) => set({ grid }) }), {
    name: "palaloe.inbox-grid",
  }),
);

/**
 * The address bar holds what is on screen (`?chat=`, `?queue=`, `?account=`,
 * `?unread=`), so a link, a reload and the back button all land in the same
 * place.
 */
function useInboxUrl() {
  const pathname = usePathname();
  const params = useSearchParams();
  const queue = params.get("queue") as TTab | null;
  const isAt = (tab: TTab) =>
    [...TABS(), ...DISCORD_TABS()].some(({ value }) => value === tab);
  return {
    chatId: params.get("chat"),
    /** A forum, whose posts are on screen. */
    roomId: params.get("room"),
    accountId: params.get("account") ?? undefined,
    unread: params.get("unread") === "true",
    queue: queue && isAt(queue) ? queue : null,
    /** `isStep`: the back button takes it back. */
    set(changes: Record<string, string | null>, isStep = false) {
      // The address itself: which account it is was put there on the first load.
      const next = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      // The server has no part in it, so it is not asked.
      const to = `${pathname}${next.size > 0 ? `?${next}` : ""}`;
      if (isStep) window.history.pushState(null, "", to);
      else window.history.replaceState(null, "", to);
    },
  };
}

/** Chats of one channel, or of all of them, with the open one beside the list. */
export function Inbox({ platform }: { platform?: TPlatform }) {
  const url = useInboxUrl();
  const { grid, setGrid } = useGrid();
  const agentName = useAgentName();
  const { data: accounts = [] } = useChannels();
  const mixed = new Set(accounts.map(({ type }) => type)).size > 1;
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ConversationFilters>(EMPTY_FILTERS);

  // A channel with several accounts is opened at one of them.
  const entry = useChannelEntries().find(
    ({ active, accountId }) => active && accountId,
  );
  const isUnset = !!platform && !url.accountId && !url.chatId;
  const pick = isUnset ? entry?.accountId : undefined;
  // On the first load the address changes without anyone here hearing of it.
  const accountId = url.accountId ?? pick;
  useEffect(() => {
    if (!pick) return;
    const next = new URLSearchParams(window.location.search);
    next.set("account", pick);
    window.history.replaceState(null, "", `?${next}`);
  }, [pick]);

  // Whose list it is has stopped: nothing comes in until it is put right.
  const own = accounts.filter(
    ({ type, sample }) => type === platform && !sample,
  );
  const account =
    own.find(({ id }) => id === accountId) ??
    (own.length === 1 ? own[0] : undefined);
  const off = account && !account.canSend ? account : null;

  // A bot that was signed out knows of no servers: its chats are a list like any other.
  const tree = useDiscordTree(
    platform === "DISCORD" && account && !off ? account.id : undefined,
  );
  const hasServers =
    platform === "DISCORD" &&
    !!account?.groups &&
    !off &&
    (!tree.data?.isReady || tree.data.servers.length > 0);
  const queue: TTab =
    url.queue === "rooms" && !hasServers
      ? "all"
      : (url.queue ?? (hasServers ? "rooms" : "all"));
  const inRooms = queue === "rooms";
  const unreadPrivate = useUnreadPrivate(hasServers ? account?.id : undefined);

  const query: TChatFilters = {
    platform,
    channelId: accountId,
    queue: queue === "all" || inRooms ? undefined : queue,
    kind: !hasServers
      ? undefined
      : inRooms
        ? "groups"
        : queue === "all"
          ? "people"
          : undefined,
    unread: url.unread || undefined,
    search: useSettled(inRooms ? "" : search.trim()) || undefined,
  };
  const list = useChats(query);
  const loaded = useMemo(
    () => list.data?.pages.flatMap((page) => page.entries) ?? [],
    [list.data],
  );
  const chats = useMemo(
    () => applyConversationFilters(loaded, filters),
    [loaded, filters],
  );

  // Not one chat, rather than none that fit what was asked for.
  const isEmpty =
    !hasServers &&
    queue === "all" &&
    !url.unread &&
    !accountId &&
    !query.search &&
    list.isSuccess &&
    !list.isPlaceholderData &&
    loaded.length === 0;

  const mayReply = useMay()("inbox", "edit");
  const selection = useSelection(chats.map(({ id }) => id));
  const open = useOpenChat(url.chatId, loaded);
  const showChat = (!!url.chatId || !!url.roomId) && !grid;

  // On a phone a chat is a screen of its own, which the back button leaves.
  const isPhone = useIsMobile();
  const stepped = useRef(false);
  const openChat = (id: string) => {
    setGrid(false);
    stepped.current = isPhone && !showChat;
    url.set({ chat: id, room: null }, stepped.current);
  };
  const closeChat = () => {
    if (stepped.current) window.history.back();
    else url.set({ chat: null, room: null });
    stepped.current = false;
  };

  // A channel is a chat once it is opened, and what was said in it is fetched then.
  const openRoom = useOpenRoom(account?.id ?? "");
  const opening = openRoom.isPending ? openRoom.variables : null;
  const wanted = useRef<string | null>(null);
  const pickRoom = (room: TDiscordRoom) => {
    wanted.current = room.id;
    if (isForum(room)) {
      setGrid(false);
      stepped.current = isPhone && !showChat;
      url.set({ room: room.id, chat: null }, stepped.current);
      return;
    }
    if (room.chatId) openChat(room.chatId);
    openRoom.mutate(room.id, {
      onSuccess: ({ id }) => {
        // Someone who went on meanwhile stays where they are.
        if (wanted.current === room.id && !room.chatId) openChat(id);
      },
    });
  };
  const forum =
    (url.roomId &&
      tree.data?.servers
        .flatMap((server) =>
          server.categories.flatMap(({ channels }) =>
            channels.map((channel) => ({ server, channel, room: channel })),
          ),
        )
        .find(({ channel }) => channel.id === url.roomId)) ||
    null;
  const openRoomId =
    opening ??
    url.roomId ??
    (open.chat?.contact?.isGroup ? open.chat.externalId : null);
  const isOpening =
    !!opening &&
    !roomsOfTree(tree.data).find(({ id }) => id === opening)?.chatId;

  return (
    <div className="absolute inset-0 flex">
      <section
        aria-label={t("Conversations")}
        className={cn(
          "w-full shrink-0 flex-col md:pt-2 lg:flex lg:w-[20.5rem]",
          showChat ? "hidden" : "flex",
        )}
      >
        <ListHeader
          platform={platform}
          account={account}
          search={search}
          onSearchChange={setSearch}
          searchesRooms={inRooms}
          filters={filters}
          onFiltersChange={setFilters}
          unread={url.unread}
          onUnreadChange={(on) => url.set({ unread: on ? "true" : null })}
          grid={grid}
          onGridChange={setGrid}
        />
        <div className="flex shrink-0 flex-col gap-1.5 px-2 pb-2 max-md:px-4">
          {off && !isEmpty ? (
            <AccountOffBar account={off} className={cn(!grid && "lg:hidden")} />
          ) : null}
          <Queues
            platform={platform}
            accountId={accountId}
            tabs={hasServers ? DISCORD_TABS() : TABS()}
            waiting={
              hasServers
                ? {
                    rooms: unreadInServers(tree.data?.servers),
                    all: unreadPrivate,
                  }
                : undefined
            }
            value={queue}
            onChange={(next) => {
              setSearch("");
              url.set({
                queue: next === (hasServers ? "rooms" : "all") ? null : next,
              });
            }}
          />
          <ActiveFilterChips value={filters} onChange={setFilters} />
          {countActiveFilters(filters) > 0 && list.isSuccess ? (
            <p className="text-subtle-foreground px-1 text-xs tabular-nums">
              {t("{chats} of {loaded} loaded", {
                chats: chats.length,
                loaded: compactCount(loaded.length),
              })}
            </p>
          ) : null}
        </div>

        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-[7px] pb-[calc(var(--tab-bar)+0.5rem)]">
          {inRooms && account ? (
            <DiscordTree
              accountId={account.id}
              tree={tree}
              search={search}
              unread={url.unread}
              openId={openRoomId}
              onOpen={pickRoom}
            />
          ) : (
            <ListBody
              list={list}
              chats={chats}
              loadedCount={loaded.length}
              empty={
                isEmpty ? (
                  <>
                    <p className="text-subtle-foreground hidden px-2.5 py-2 text-xs lg:block">
                      {t("No chats yet")}
                    </p>
                    {/* The right side is hidden on a phone, so it goes here. */}
                    {off ? (
                      <AccountOff
                        account={off}
                        className="px-6 py-10 lg:hidden"
                      />
                    ) : (
                      <InboxWelcome
                        platform={platform}
                        className="px-6 py-10 lg:hidden"
                      />
                    )}
                  </>
                ) : (
                  <EmptyQueue
                    queue={queue}
                    unread={url.unread}
                    searching={!!search}
                  />
                )
              }
              isFiltered={countActiveFilters(filters) > 0}
              onClearFilters={() => setFilters(EMPTY_FILTERS)}
              renderRow={(chat) => (
                <ChatMenu
                  chat={chat}
                  onSelect={
                    mayReply && !selection.isOn
                      ? () => selection.toggle(chat.id)
                      : undefined
                  }
                >
                  <ConversationRow
                    chat={chat}
                    showChannel={!platform && mixed}
                    showAccount={!accountId}
                    agentName={agentName}
                    active={showChat && chat.id === url.chatId}
                    selection={mayReply ? selection : undefined}
                    onOpen={() => openChat(chat.id)}
                  />
                </ChatMenu>
              )}
            />
          )}
        </div>
        {selection.isOn ? (
          <ChatsSelection
            selection={selection}
            chats={chats}
            className="mx-2 mb-[calc(var(--tab-bar)+0.5rem)] shrink-0"
          />
        ) : null}
      </section>

      <div
        className={cn(
          "bg-background md:shadow-panel min-w-0 flex-1 flex-col overflow-hidden md:my-2 md:mr-2 md:rounded-xl lg:flex",
          showChat ? "flex" : "hidden",
        )}
      >
        {grid ? (
          <Grid chats={chats} isLoading={list.isLoading} onOpen={openChat} />
        ) : isOpening ? (
          <ThreadSkeleton />
        ) : forum && account ? (
          <Forum
            key={forum.channel.id}
            channelId={account.id}
            spot={forum}
            onOpen={pickRoom}
            onOpened={openChat}
            onClose={closeChat}
          />
        ) : open.chat ? (
          <Thread
            key={open.chat.id}
            chat={open.chat}
            onClose={closeChat}
            onOpenChat={openChat}
          />
        ) : open.isMissing ? (
          <EmptyState
            icon={
              <Icon
                icon="solar:chat-round-off-bold-duotone"
                className="size-8"
                aria-hidden
              />
            }
            title={t("This chat can't be opened")}
            action={{
              label: t("Back to the list"),
              onClick: () => url.set({ chat: null }),
            }}
            className="flex-1"
          />
        ) : url.chatId ? (
          <ThreadSkeleton />
        ) : off ? (
          <AccountOff account={off} />
        ) : isEmpty ? (
          <InboxWelcome platform={platform} className="flex-1 px-6" />
        ) : list.isLoading && !inRooms ? null : (
          <EmptyState
            icon={<Icon icon="solar:dialog-bold-duotone" aria-hidden />}
            title={inRooms ? t("Pick a channel") : t("Pick a chat")}
            className="flex-1"
          />
        )}
      </div>
    </div>
  );
}

const EMPTY_QUEUE = inWords(
  () =>
    ({
      mine: {
        icon: "solar:user-check-rounded-bold-duotone",
        title: t("None of yours"),
        text: t("Take one over to see it here."),
      },
      unassigned: {
        icon: "solar:check-read-bold-duotone",
        title: t("Nobody is waiting"),
        text: undefined,
      },
      ai: {
        icon: "solar:sparkles-bold-duotone",
        title: t("The AI has no chats"),
        text: undefined,
      },
      all: {
        icon: "solar:inbox-bold-duotone",
        title: t("No chats here"),
        text: undefined,
      },
    }) as const,
);

/** There are chats, but none that fit the tab, the search or "Unread". */
function EmptyQueue({
  queue,
  unread,
  searching,
}: {
  queue: TTab;
  unread: boolean;
  searching: boolean;
}) {
  const { data: channels } = useChannels();
  const aiIsOff =
    queue === "ai" && channels?.every((channel) => !channel.chatbotEnabled);
  const { icon, title, text } = searching
    ? {
        icon: "solar:minimalistic-magnifier-x-bold-duotone",
        title: t("No chats found"),
        text: undefined,
      }
    : unread
      ? {
          icon: "solar:check-read-bold-duotone",
          title: t("All caught up"),
          text: undefined,
        }
      : EMPTY_QUEUE()[queue === "rooms" ? "all" : queue];
  return (
    <EmptyState
      icon={<Icon icon={icon} aria-hidden />}
      title={title}
      description={
        aiIsOff && !searching
          ? t("It isn't answering on any channel yet.")
          : text
      }
      action={
        aiIsOff && !searching
          ? { label: t("Choose channels"), href: "/ai-chats" }
          : undefined
      }
      className="px-6 py-10"
    />
  );
}

/**
 * The open chat: its full thread, or what the list knows of it until that
 * arrives. While it is on screen, new messages count as read.
 */
function useOpenChat(id: string | null, loaded: TChat[]) {
  const { data, isError } = useChat(id);
  const inList = loaded.find((chat) => chat.id === id);
  const chat = data ?? inList ?? null;

  const { mutate: markRead } = useMarkRead();
  // Whoever only looks leaves it unread for the ones who answer.
  const mayRead = useMay()("inbox", "edit");
  const unread = mayRead ? (data?.unreadCount ?? 0) : 0;
  useEffect(() => {
    if (!id || unread === 0) return;
    const read = () => {
      if (!document.hidden) markRead(id);
    };
    read();
    // Opened in a background tab, it is read once someone looks.
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [id, unread, markRead]);

  return { chat, isMissing: isError && !chat };
}

function ThreadSkeleton() {
  return (
    <div
      className="flex flex-1 flex-col justify-end gap-5 p-4"
      aria-busy="true"
      aria-label={t("Loading chat")}
    >
      {[60, 80, 45].map((width) => (
        <div key={width} className="flex gap-2.5">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <Skeleton className="h-12 max-w-xl" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  );
}

function Queues({
  platform,
  accountId,
  tabs,
  waiting,
  value,
  onChange,
}: {
  platform?: TPlatform;
  accountId?: string;
  tabs: TTabs;
  /** What is unread behind one, where that is not for the server to count. */
  waiting?: Partial<Record<TTab, number>>;
  value: TTab;
  onChange: (value: TTab) => void;
}) {
  const { data } = useChatCounts({ platform, channelId: accountId });
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onChange(next as typeof value)}
    >
      <TabsList className="bg-sidebar-accent/80 h-8 w-full">
        {tabs.map((tab) => {
          // The AI's chats are not work waiting for anyone.
          const count =
            tab.value === "mine" || tab.value === "unassigned"
              ? data?.queues[tab.value]
              : waiting?.[tab.value];
          return (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="flex-auto gap-1 px-1.5 text-xs max-md:text-sm"
            >
              {tab.label}
              {count ? (
                <span className="text-subtle-foreground font-normal tabular-nums">
                  {compactCount(count)}
                </span>
              ) : null}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}

/** The channel's other pages, in sight from its inbox. */
function ChannelPages({ platform }: { platform: TPlatform }) {
  const { channel, label } = PLATFORM_META[platform];
  const area = CHANNEL_AREAS().find((one) => one.channel === channel);
  const may = useMay();
  const pages = area?.items.slice(1).filter((item) => isOpen(item, may)) ?? [];
  if (pages.length === 0) return null;
  return (
    <nav
      aria-label={t("{name} pages", { name: label })}
      className="grid auto-cols-fr grid-flow-col gap-px"
    >
      {pages.map((page) => (
        <Link
          key={page.url}
          prefetch={false}
          href={page.url}
          className="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-sidebar-ring/50 active:bg-sidebar-accent flex min-w-0 flex-col items-center gap-1 rounded-lg pt-2 pb-1.5 transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none"
        >
          <Icon icon={page.icon} className="size-5" aria-hidden />
          <span className="text-2xs max-w-full truncate font-medium">
            {page.title}
          </span>
        </Link>
      ))}
    </nav>
  );
}

const TITLE =
  "font-display truncate text-[1.0625rem] font-bold tracking-[-0.02em] max-md:text-[1.625rem] max-md:leading-9 max-md:tracking-[-0.025em]";

/**
 * Whose chats these are. The rail beside it leads to the others; a phone has none,
 * so there the name opens the list of them.
 */
function ChannelTitle({
  platform,
  account,
}: {
  platform?: TPlatform;
  account?: TCrmChannel;
}) {
  const entries = useChannelEntries();
  const meta = platform ? PLATFORM_META[platform] : null;
  const name =
    (account && accountAddress(account)) ??
    meta?.label ??
    (entries.length > 0 ? t("All channels") : t("Inbox"));
  const title = (
    <>
      {meta ? (
        <Icon
          icon={account ? logoOf(account) : meta.logo}
          className={cn(
            "size-4 shrink-0 max-md:size-5.5",
            account && !account.canSend && "opacity-50 grayscale",
          )}
          aria-hidden
        />
      ) : null}
      <span className={TITLE} title={name}>
        {name}
      </span>
    </>
  );
  return (
    <>
      <div
        className={cn(
          "mr-auto flex h-8 min-w-0 items-center gap-2 px-2",
          entries.length > 0 && "max-md:hidden",
        )}
      >
        {title}
      </div>
      {entries.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="focus-visible:ring-sidebar-ring/50 data-[state=open]:bg-sidebar-accent mr-auto -ml-2 flex h-11 min-w-0 items-center gap-2 rounded-md px-2 focus-visible:ring-2 focus-visible:outline-none md:hidden"
            >
              {title}
              <Icon
                icon="solar:alt-arrow-down-linear"
                className="text-subtle-foreground size-4 shrink-0"
                aria-hidden
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuItem asChild>
              <Link href="/inbox">
                <Icon
                  icon="solar:inbox-linear"
                  className="size-4"
                  aria-hidden
                />
                {t("All channels")}
              </Link>
            </DropdownMenuItem>
            {entries.map((entry) => (
              <DropdownMenuItem key={entry.key} asChild>
                <Link href={entry.href}>
                  <Icon
                    icon={PLATFORM_LOGO[entry.area.id]}
                    className="size-4"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {entry.title}
                    {entry.address ? (
                      <span className="text-subtle-foreground ml-2 text-xs">
                        {entry.address}
                      </span>
                    ) : null}
                  </span>
                  <AccountTag accountId={entry.accountId} className="ml-auto" />
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </>
  );
}

const PLATFORM_LOGO: Record<string, string> = Object.fromEntries(
  Object.values(PLATFORM_META).map(({ channel, logo }) => [channel, logo]),
);

function ListHeader({
  search,
  onSearchChange,
  searchesRooms,
  filters,
  onFiltersChange,
  unread,
  onUnreadChange,
  grid,
  onGridChange,
  ...whose
}: React.ComponentProps<typeof ChannelTitle> & {
  search: string;
  onSearchChange: (search: string) => void;
  /** Of a server's channels: by name only, so there is nothing to filter by. */
  searchesRooms: boolean;
  filters: ConversationFilters;
  onFiltersChange: (filters: ConversationFilters) => void;
  unread: boolean;
  onUnreadChange: (on: boolean) => void;
  grid: boolean;
  onGridChange: (on: boolean) => void;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount = countActiveFilters(filters);

  return (
    <div className="flex shrink-0 flex-col gap-2 px-2 pb-2 max-md:px-4">
      <div className="flex h-12 items-center gap-0.5 max-md:-mr-2 max-md:h-14">
        <ChannelTitle {...whose} />
        <Button
          variant="ghost"
          size="icon"
          className={ICON_BUTTON_CLASS}
          title={unread ? t("Show all") : t("Only unread")}
          aria-label={t("Only unread")}
          aria-pressed={unread}
          onClick={() => onUnreadChange(!unread)}
        >
          <Icon
            icon={
              unread
                ? "solar:chat-round-unread-bold"
                : "solar:chat-round-unread-linear"
            }
          />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn(ICON_BUTTON_CLASS, "hidden lg:inline-flex")}
          title={grid ? t("Hide the grid") : t("Show chats as a grid")}
          aria-label={t("Grid of live chats")}
          aria-pressed={grid}
          onClick={() => onGridChange(!grid)}
        >
          <Icon icon="solar:widget-linear" />
        </Button>
      </div>
      {whose.platform ? <ChannelPages platform={whose.platform} /> : null}
      <div className="bg-sidebar-accent/80 focus-within:bg-background focus-within:shadow-lift flex h-9 items-center gap-2 rounded-lg pr-1 pl-2.5 transition-[background-color,box-shadow] duration-(--duration-fast) max-md:h-11 max-md:rounded-xl max-md:pl-3">
        <Icon
          icon="solar:magnifier-linear"
          className="text-subtle-foreground size-4 shrink-0"
          aria-hidden
        />
        <input
          type="search"
          value={search}
          placeholder={
            searchesRooms ? t("Search channels") : t("Search name or number")
          }
          aria-label={searchesRooms ? t("Search channels") : t("Search chats")}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onSearchChange("")}
          className="placeholder:text-subtle-foreground touch:text-base min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {search ? (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground size-7"
            aria-label={t("Clear the search")}
            onClick={() => onSearchChange("")}
          >
            <Icon icon="solar:close-linear" className="size-3.5" />
          </Button>
        ) : searchesRooms ? null : (
          <Button
            variant="ghost"
            size="icon"
            className={ICON_BUTTON_CLASS}
            title={t("Filters")}
            aria-label={
              filterCount > 0
                ? t("Filters, {n} active", { n: filterCount })
                : t("Filters")
            }
            onClick={() => setFiltersOpen(true)}
          >
            <Icon icon="solar:tuning-2-linear" />
            {filterCount > 0 ? (
              <span
                className="bg-foreground text-background absolute -top-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full text-[9px] leading-none font-semibold tabular-nums"
                aria-hidden
              >
                {filterCount}
              </span>
            ) : null}
          </Button>
        )}
      </div>
      <FilterSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        value={filters}
        onApply={onFiltersChange}
      />
    </div>
  );
}

function ListBody({
  list,
  chats,
  loadedCount,
  empty,
  isFiltered,
  onClearFilters,
  renderRow,
}: {
  list: ReturnType<typeof useChats>;
  chats: TChat[];
  /** Before the filters of this page. */
  loadedCount: number;
  /** Shown when there is nothing to list. */
  empty: React.ReactNode;
  isFiltered: boolean;
  onClearFilters: () => void;
  renderRow: (chat: TChat) => React.ReactNode;
}) {
  const {
    isLoading,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = list;

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label={t("Loading chats")}>
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-2.5 py-2">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3 w-2/5" />
              <Skeleton className="h-2.5 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (chats.length === 0) {
    if (isError)
      return (
        <ErrorState
          title={t("Couldn't load chats")}
          onRetry={() => void refetch()}
          className="px-6 py-10"
        />
      );
    if (isFiltered && loadedCount > 0)
      return (
        <EmptyState
          icon={<Icon icon="solar:filter-x-bold-duotone" aria-hidden />}
          title={t("No chats match")}
          description={t("Of the {n} loaded so far.", {
            n: loadedCount,
          })}
          action={
            hasNextPage
              ? {
                  label: isFetchingNextPage ? t("Loading…") : t("Load more"),
                  onClick: () => void fetchNextPage(),
                }
              : { label: t("Clear filters"), onClick: onClearFilters }
          }
          className="px-6 py-10"
        />
      );
    return empty;
  }

  return (
    <>
      {sectionsOf(chats).map(({ title, chats: those }) => (
        <section key={title} aria-label={title}>
          {/* Stays while its chats go by. */}
          <h2 className="bg-sidebar text-subtle-foreground sticky top-0 z-10 flex h-7 items-center px-2.5 text-xs font-medium">
            {title}
          </h2>
          <ul className="flex flex-col">
            {those.map((chat) => (
              // Rows out of sight are neither laid out nor drawn.
              <li
                key={chat.id}
                className="p-px [contain-intrinsic-size:auto_4.375rem] [content-visibility:auto]"
              >
                {renderRow(chat)}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {hasNextPage ? (
        <LoadMore
          isLoading={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
        />
      ) : null}
    </>
  );
}

/** By how long ago, in the order they are in. */
function sectionsOf(chats: TChat[]) {
  const sections: { title: string; chats: TChat[] }[] = [];
  for (const chat of chats) {
    const title = formatPeriod(chat.lastMessageAt);
    const last = sections.at(-1);
    if (last?.title === title) last.chats.push(chat);
    else sections.push({ title, chats: [chat] });
  }
  return sections;
}

/** Loads the next page once the end of the list scrolls into view. */
function LoadMore({
  isLoading,
  onLoadMore,
}: {
  isLoading: boolean;
  onLoadMore: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || isLoading) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) onLoadMore();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoading, onLoadMore]);

  return (
    <div
      ref={ref}
      className="text-muted-foreground flex h-10 items-center justify-center gap-2 text-xs"
    >
      <Icon
        icon="solar:loader-linear"
        className="size-3.5 animate-spin"
        aria-hidden
      />
      {t("Loading more…")}
    </div>
  );
}

/** The latest chats side by side, for keeping an eye on several at once. */
function Grid({
  chats,
  isLoading,
  onOpen,
}: {
  chats: TChat[];
  isLoading: boolean;
  onOpen: (id: string) => void;
}) {
  if (chats.length === 0 && !isLoading) {
    return (
      <EmptyState
        icon={<Icon icon="solar:widget-bold-duotone" aria-hidden />}
        title={t("No chats to show")}
        className="flex-1"
      />
    );
  }
  return (
    <div className="bg-muted/60 custom-scrollbar flex-1 overflow-y-auto p-3">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3">
        {isLoading
          ? [0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[26rem] rounded-xl" />
            ))
          : chats
              .slice(0, GRID_SIZE)
              .map((chat) => (
                <ConversationCard
                  key={chat.id}
                  chat={chat}
                  onOpen={() => onOpen(chat.id)}
                />
              ))}
      </div>
    </div>
  );
}
