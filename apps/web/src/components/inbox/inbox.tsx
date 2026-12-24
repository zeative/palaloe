"use client";

import type { TCrmConversationQueue } from "@palaloe/contracts";
import { Icon } from "@iconify/react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CHANNEL_AREAS } from "@/app/(protected)/_constants/nav";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import {
  type TChat,
  type TChatFilters,
  useChat,
  useChatCounts,
  useChats,
  useMarkRead,
} from "@/services/inbox";
import { useChannels } from "@/services/channels";
import { cn } from "@/utils/classname";
import { ConversationCard } from "./conversation-card";
import { ConversationRow } from "./conversation-row";
import {
  ActiveFilterChips,
  type ConversationFilters,
  EMPTY_FILTERS,
  FilterSheet,
  applyConversationFilters,
  countActiveFilters,
} from "./filter-sheet";
import { compactCount } from "./format";
import { useAgentName } from "./handler";
import { Thread } from "./thread";

const TABS: { value: "all" | TCrmConversationQueue; label: string }[] = [
  { value: "mine", label: "Mine" },
  { value: "unassigned", label: "Unassigned" },
  { value: "ai", label: "AI" },
  { value: "all", label: "All" },
];

// The grid shows the latest chats, in the same order and filters as the list.
const GRID_SIZE = 6;
const ICON_BUTTON_CLASS =
  "text-muted-foreground hover:text-foreground aria-pressed:bg-sidebar-accent aria-pressed:text-foreground hover:bg-sidebar-accent relative size-7";

const LIST_MOTION = {
  initial: { opacity: 0, y: -8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
} as const;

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
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const queue = params.get("queue");
  return {
    chatId: params.get("chat"),
    accountId: params.get("account") ?? undefined,
    unread: params.get("unread") === "true",
    queue: TABS.some((tab) => tab.value === queue)
      ? (queue as (typeof TABS)[number]["value"])
      : "all",
    set(changes: Record<string, string | null>) {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
  };
}

/** Chats of one channel, or of all of them, with the open one beside the list. */
export function Inbox({ platform }: { platform?: TPlatform }) {
  const url = useInboxUrl();
  const { grid, setGrid } = useGrid();
  const agentName = useAgentName();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ConversationFilters>(EMPTY_FILTERS);

  const query: TChatFilters = {
    platform,
    channelId: url.accountId,
    queue: url.queue === "all" ? undefined : url.queue,
    unread: url.unread || undefined,
    // Typing does not ask for every letter.
    search: useDeferredValue(search.trim()) || undefined,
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

  const open = useOpenChat(url.chatId, loaded);
  const showChat = !!url.chatId && !grid;

  const openChat = (id: string) => {
    setGrid(false);
    url.set({ chat: id });
  };

  return (
    <div className="bg-background absolute inset-0 flex overflow-hidden">
      <section
        aria-label="Conversations"
        className={cn(
          "bg-sidebar w-full shrink-0 flex-col border-r lg:flex lg:w-[18.5rem]",
          showChat ? "hidden" : "flex",
        )}
      >
        <ListHeader
          platform={platform}
          accountId={url.accountId}
          // The open chat may belong to the account being left.
          onAccountChange={(id) => url.set({ account: id, chat: null })}
          search={search}
          onSearchChange={setSearch}
          filters={filters}
          onFiltersChange={setFilters}
          grid={grid}
          onGridChange={setGrid}
        />
        <div className="flex shrink-0 flex-col gap-1.5 px-2.5 pb-1.5">
          <Queues
            platform={platform}
            value={url.queue}
            onChange={(queue) =>
              url.set({ queue: queue === "all" ? null : queue })
            }
          />
          <div className="text-muted-foreground flex h-6 items-center justify-between pl-1 text-xs">
            <span className="tabular-nums">
              {list.isLoading
                ? null
                : countActiveFilters(filters) > 0
                  ? `${chats.length} of ${compactCount(loaded.length)} loaded`
                  : countLabel(list.data?.pages[0]?.totalData ?? 0)}
            </span>
            <button
              type="button"
              aria-pressed={url.unread}
              onClick={() => url.set({ unread: url.unread ? null : "true" })}
              className="hover:text-foreground aria-pressed:bg-sidebar-accent aria-pressed:text-foreground focus-visible:ring-sidebar-ring/70 flex h-6 items-center gap-1.5 rounded-md px-1.5 font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon
                icon={
                  url.unread ? "lucide:check" : "lucide:message-circle-more"
                }
                className="size-3.5"
                aria-hidden
              />
              Unread
            </button>
          </div>
          <ActiveFilterChips value={filters} onChange={setFilters} />
        </div>

        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
          <ListBody
            list={list}
            chats={chats}
            loadedCount={loaded.length}
            emptyText={
              search
                ? "Try a different name or number."
                : url.unread
                  ? "Everything has been read."
                  : EMPTY_TEXT[url.queue]
            }
            isFiltered={countActiveFilters(filters) > 0}
            onClearFilters={() => setFilters(EMPTY_FILTERS)}
            renderRow={(chat) => (
              <ConversationRow
                chat={chat}
                showChannel={!platform}
                agentName={agentName}
                active={showChat && chat.id === url.chatId}
                onOpen={() => openChat(chat.id)}
              />
            )}
          />
        </div>
      </section>

      <div
        className={cn(
          "min-w-0 flex-1 flex-col lg:flex",
          showChat ? "flex" : "hidden",
        )}
      >
        {grid ? (
          <Grid chats={chats} isLoading={list.isLoading} onOpen={openChat} />
        ) : open.chat ? (
          <Thread
            key={open.chat.id}
            chat={open.chat}
            onClose={() => url.set({ chat: null })}
          />
        ) : open.isMissing ? (
          <EmptyState
            icon={
              <Icon
                icon="lucide:message-circle-off"
                className="size-8"
                aria-hidden
              />
            }
            title="This chat can't be opened"
            description="It may have been deleted, or the link is wrong."
            action={{
              label: "Back to the list",
              onClick: () => url.set({ chat: null }),
            }}
            className="flex-1"
          />
        ) : url.chatId ? (
          <ThreadSkeleton />
        ) : (
          <EmptyState
            icon={
              <Icon
                icon="lucide:messages-square"
                className="text-subtle-foreground size-8"
                aria-hidden
              />
            }
            title="Pick a chat"
            description="Choose a conversation from the list to read it and reply."
            className="flex-1"
          />
        )}
      </div>
    </div>
  );
}

const EMPTY_TEXT = {
  mine: "Chats you take over show up here.",
  unassigned: "Nobody is waiting for a person.",
  ai: "Chats the AI answers show up here.",
  all: "New chats show up here.",
} as const;

const countLabel = (count: number) =>
  `${compactCount(count)} ${count === 1 ? "chat" : "chats"}`;

/**
 * The open chat: its full thread, or what the list knows of it until that
 * arrives. While it is on screen, new messages count as read.
 */
function useOpenChat(id: string | null, loaded: TChat[]) {
  const { data, isError } = useChat(id);
  const inList = loaded.find((chat) => chat.id === id);
  const chat = data ?? inList ?? null;

  const { mutate: markRead } = useMarkRead();
  const unread = data?.unreadCount ?? 0;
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
      aria-label="Loading chat"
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
  value,
  onChange,
}: {
  platform?: TPlatform;
  value: (typeof TABS)[number]["value"];
  onChange: (value: (typeof TABS)[number]["value"]) => void;
}) {
  const { data } = useChatCounts(platform);
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onChange(next as typeof value)}
    >
      <TabsList className="bg-sidebar-accent h-8 w-full">
        {TABS.map((tab) => {
          // The AI's chats are not work waiting for anyone.
          const count =
            tab.value === "mine" || tab.value === "unassigned"
              ? data?.queues[tab.value]
              : 0;
          return (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="flex-auto gap-1 px-1.5 text-xs"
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

/** Which channel and account the list is about, and the way to its other pages. */
function ChannelPicker({
  platform,
  accountId,
  onAccountChange,
}: {
  platform?: TPlatform;
  accountId?: string;
  onAccountChange: (id: string | null) => void;
}) {
  const { data: channels = [] } = useChannels();
  const meta = platform ? PLATFORM_META[platform] : null;
  const accounts = channels.filter((channel) => channel.type === platform);
  const selected = accounts.find((account) => account.id === accountId);
  const pages =
    CHANNEL_AREAS.find((area) => area.channel === meta?.channel)?.items.slice(
      1,
    ) ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="hover:bg-sidebar-accent focus-visible:ring-sidebar-ring/70 data-[state=open]:bg-sidebar-accent mr-auto flex h-8 min-w-0 items-center gap-2 rounded-md px-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          {meta ? (
            <Icon icon={meta.logo} className="size-4 shrink-0" aria-hidden />
          ) : null}
          <span className="truncate text-sm font-semibold">
            {selected?.name ?? meta?.label ?? "All channels"}
          </span>
          <Icon
            icon="lucide:chevron-down"
            className="text-subtle-foreground size-3.5 shrink-0"
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {accounts.length > 1 ? (
          <>
            <DropdownMenuLabel className="text-muted-foreground text-xs font-medium">
              {meta?.label} accounts
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={accountId ?? ""}
              onValueChange={(id) => onAccountChange(id || null)}
            >
              <DropdownMenuRadioItem value="">
                All accounts
              </DropdownMenuRadioItem>
              {accounts.map((account) => (
                <DropdownMenuRadioItem key={account.id} value={account.id}>
                  <span className="truncate">{account.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {pages.length > 0 ? (
          <>
            {pages.map((page) => (
              <DropdownMenuItem key={page.url} asChild>
                <Link href={page.url}>
                  <Icon icon={page.icon} className="size-4" aria-hidden />
                  {page.title}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        ) : null}
        {platform ? (
          <DropdownMenuItem asChild>
            <Link href="/inbox">
              <Icon icon="lucide:inbox" className="size-4" aria-hidden />
              All channels
            </Link>
          </DropdownMenuItem>
        ) : (
          CHANNEL_AREAS.map((area) => (
            <DropdownMenuItem key={area.id} asChild>
              <Link href={area.items[0].url}>
                <Icon
                  icon={PLATFORM_LOGO[area.id]}
                  className="size-4"
                  aria-hidden
                />
                {area.title}
              </Link>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuItem asChild>
          <Link href="/accounts">
            <Icon icon="lucide:plug" className="size-4" aria-hidden />
            Manage accounts
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const PLATFORM_LOGO: Record<string, string> = Object.fromEntries(
  Object.values(PLATFORM_META).map(({ channel, logo }) => [channel, logo]),
);

function ListHeader({
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  grid,
  onGridChange,
  ...picker
}: React.ComponentProps<typeof ChannelPicker> & {
  search: string;
  onSearchChange: (search: string) => void;
  filters: ConversationFilters;
  onFiltersChange: (filters: ConversationFilters) => void;
  grid: boolean;
  onGridChange: (on: boolean) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount = countActiveFilters(filters);
  const closeSearch = () => {
    onSearchChange("");
    setSearching(false);
  };

  return (
    <div className="flex h-12 shrink-0 items-center gap-0.5 px-2">
      <SidebarTrigger className="text-muted-foreground shrink-0 md:hidden" />
      {searching || search ? (
        <div className="bg-background shadow-lift flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2">
          <Icon
            icon="lucide:search"
            className="text-subtle-foreground size-4 shrink-0"
            aria-hidden
          />
          <input
            autoFocus
            value={search}
            placeholder="Search by name or number"
            aria-label="Search chats"
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && closeSearch()}
            className="placeholder:text-subtle-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            aria-label="Close search"
            onClick={closeSearch}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-sidebar-ring/70 grid size-5 shrink-0 place-items-center rounded-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon icon="lucide:x" className="size-3.5" />
          </button>
        </div>
      ) : (
        <>
          <ChannelPicker {...picker} />
          <Button
            variant="ghost"
            size="icon"
            className={ICON_BUTTON_CLASS}
            title="Search"
            aria-label="Search chats"
            onClick={() => setSearching(true)}
          >
            <Icon icon="lucide:search" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={ICON_BUTTON_CLASS}
            title="Filters"
            aria-label={
              filterCount > 0 ? `Filters, ${filterCount} active` : "Filters"
            }
            onClick={() => setFiltersOpen(true)}
          >
            <Icon icon="lucide:list-filter" />
            {filterCount > 0 ? (
              <span
                className="bg-foreground text-background absolute -top-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full text-[9px] leading-none font-semibold tabular-nums"
                aria-hidden
              >
                {filterCount}
              </span>
            ) : null}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={cn(ICON_BUTTON_CLASS, "hidden lg:inline-flex")}
            title={grid ? "Hide the grid" : "Show chats as a grid"}
            aria-label="Grid of live chats"
            aria-pressed={grid}
            onClick={() => onGridChange(!grid)}
          >
            <Icon icon="lucide:layout-grid" />
          </Button>
        </>
      )}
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
  emptyText,
  isFiltered,
  onClearFilters,
  renderRow,
}: {
  list: ReturnType<typeof useChats>;
  chats: TChat[];
  /** Before the filters of this page. */
  loadedCount: number;
  emptyText: string;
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
      <div aria-busy="true" aria-label="Loading chats">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex items-center gap-2.5 px-2 py-[7px]">
            <Skeleton className="size-8 shrink-0 rounded-full" />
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
          title="Couldn't load chats"
          description="Check your connection and try again."
          onRetry={() => void refetch()}
          className="px-6 py-10"
        />
      );
    if (isFiltered && loadedCount > 0)
      return (
        <EmptyState
          icon={<Icon icon="lucide:filter-x" className="size-7" aria-hidden />}
          title="No chats match"
          description={`None of the ${loadedCount} chats loaded so far fit these filters.`}
          action={
            hasNextPage
              ? {
                  label: isFetchingNextPage ? "Loading…" : "Load more chats",
                  onClick: () => void fetchNextPage(),
                }
              : { label: "Clear filters", onClick: onClearFilters }
          }
          className="px-6 py-10"
        />
      );
    return (
      <EmptyState
        icon={<Icon icon="lucide:inbox" className="size-7" aria-hidden />}
        title="No chats here"
        description={emptyText}
        className="px-6 py-10"
      />
    );
  }

  return (
    <>
      <MotionConfig reducedMotion="user">
        <ul className="flex flex-col gap-px">
          <AnimatePresence initial={false}>
            {chats.map((chat) => (
              <motion.li key={chat.id} layout="position" {...LIST_MOTION}>
                {renderRow(chat)}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </MotionConfig>
      {hasNextPage ? (
        <LoadMore
          isLoading={isFetchingNextPage}
          onLoadMore={() => void fetchNextPage()}
        />
      ) : null}
    </>
  );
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
        icon="lucide:loader-2"
        className="size-3.5 animate-spin"
        aria-hidden
      />
      Loading more…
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
        icon={
          <Icon
            icon="lucide:layout-grid"
            className="text-subtle-foreground size-8"
            aria-hidden
          />
        }
        title="No chats to show"
        description="The latest chats show up here as live cards."
        className="flex-1"
      />
    );
  }
  return (
    <div className="custom-scrollbar bg-sidebar flex-1 overflow-y-auto p-3">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3">
        {isLoading ? (
          [0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[26rem] rounded-xl" />
          ))
        ) : (
          <MotionConfig reducedMotion="user">
            <AnimatePresence initial={false}>
              {chats.slice(0, GRID_SIZE).map((chat) => (
                <motion.div
                  key={chat.id}
                  layout="position"
                  exit={{ opacity: 0 }}
                  {...LIST_MOTION}
                >
                  <ConversationCard
                    chat={chat}
                    onOpen={() => onOpen(chat.id)}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </MotionConfig>
        )}
      </div>
    </div>
  );
}
