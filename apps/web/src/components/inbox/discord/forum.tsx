"use client";

import {
  DISCORD_TITLE_MAX,
  type TDiscordMention,
  type TDiscordPost,
  type TDiscordTag,
} from "@palaloe/contracts";
import { useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { t, tn } from "@/i18n";
import {
  type TDiscordSpot,
  usePosts,
  useStartThread,
} from "@/services/discord";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { formatListTime } from "../format";
import { UnreadCount } from "../conversation-row";
import { RoomGlyph } from "./room";
import { stillIn, useTagging } from "./tagging";

const TagChip = ({ tag }: { tag: TDiscordTag }) => (
  <span className="bg-muted text-muted-foreground text-2xs inline-flex h-5 items-center gap-1 rounded-full px-2 font-medium">
    {tag.emoji ? <span aria-hidden>{tag.emoji}</span> : null}
    {tag.name}
  </span>
);

function Post({
  post,
  tags,
  onOpen,
}: {
  post: TDiscordPost;
  tags: TDiscordTag[];
  onOpen: () => void;
}) {
  const given = tags.filter(({ id }) => post.tags.includes(id));
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="hover:bg-accent/60 focus-visible:ring-ring/50 flex w-full min-w-0 flex-col gap-1 rounded-xl px-3 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <span className="flex w-full min-w-0 items-center gap-2">
          {post.isPinned ? (
            <Icon
              icon="solar:pin-bold"
              className="text-brand-text size-3.5 shrink-0"
              aria-label={t("Pinned")}
            />
          ) : null}
          <span
            className={cn(
              "min-w-0 truncate text-[0.9375rem] font-semibold",
              post.isClosed && "text-muted-foreground font-medium",
            )}
          >
            {post.name}
          </span>
          <UnreadCount count={post.unread} className="shrink-0" />
          <span className="text-subtle-foreground ml-auto shrink-0 pl-2 text-xs tabular-nums">
            {post.lastAt ? formatListTime(post.lastAt) : null}
          </span>
        </span>
        {post.text || post.author ? (
          <span className="text-muted-foreground line-clamp-1 w-full text-sm break-words">
            {post.author ? (
              <span className="text-foreground/80 font-medium">
                {post.author}
                {post.text ? ": " : null}
              </span>
            ) : null}
            {post.text}
          </span>
        ) : null}
        <span className="text-subtle-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
          {given.map((tag) => (
            <TagChip key={tag.id} tag={tag} />
          ))}
          <span className="flex items-center gap-1 tabular-nums">
            <Icon
              icon="solar:chat-round-line-linear"
              className="size-3.5"
              aria-hidden
            />
            {post.replies}
            <span className="sr-only">
              {tn(post.replies, "{n} reply", "{n} replies")}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}

/** The posts of a forum, where a chat would be. */
export function Forum({
  channelId,
  spot: { server, channel },
  onOpen,
  onOpened,
  onClose,
}: {
  channelId: string;
  spot: TDiscordSpot;
  onOpen: (post: TDiscordPost) => void;
  /** A post that was just written, by its chat. */
  onOpened: (chatId: string) => void;
  onClose: () => void;
}) {
  const list = usePosts(channelId, channel.id);
  const [writing, setWriting] = useState(false);
  const canWrite = useMay()("inbox", "edit") && channel.canWrite;
  const posts = list.data?.pages.flatMap((page) => page.posts) ?? [];
  const add = canWrite ? (
    <Button
      size="sm"
      className="rounded-lg max-md:h-9"
      onClick={() => setWriting(true)}
    >
      <Icon icon="solar:add-linear" className="size-3.5" aria-hidden />
      {t("New post")}
    </Button>
  ) : null;
  return (
    <div className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto">
      <header className="page-bar bg-background/85 sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b px-2.5 backdrop-blur-md max-md:h-15 max-md:gap-1 sm:pr-3 lg:pl-4">
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground max-md:text-foreground size-7 max-md:rounded-full lg:hidden"
          aria-label={t("Back to chats")}
          onClick={onClose}
        >
          <Icon
            icon="solar:arrow-left-linear"
            className="size-4 max-md:size-6"
          />
        </Button>
        <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-xl">
          <RoomGlyph kind={channel.kind} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate text-[0.9375rem] leading-5 font-semibold">
            {channel.name}
          </h1>
          <p className="text-subtle-foreground truncate text-xs leading-4">
            {[server.name, channel.topic].filter(Boolean).join(" · ")}
          </p>
        </div>
        {add}
      </header>
      <div className="mx-auto flex w-full max-w-[47rem] flex-1 flex-col px-2 py-2 sm:px-4">
        {list.isLoading ? (
          [0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col gap-2 px-3 py-3.5">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          ))
        ) : list.isError && posts.length === 0 ? (
          <ErrorState
            title={t("Couldn't load the posts")}
            onRetry={() => void list.refetch()}
            className="flex-1"
          />
        ) : posts.length === 0 ? (
          <EmptyState
            icon={<Icon icon="solar:chat-square-bold-duotone" aria-hidden />}
            title={t("No posts yet")}
            action={
              canWrite
                ? { label: t("New post"), onClick: () => setWriting(true) }
                : undefined
            }
            className="flex-1"
          />
        ) : (
          <ul className="flex flex-col">
            {posts.map((post) => (
              <Post
                key={post.id}
                post={post}
                tags={channel.tags}
                onOpen={() => onOpen(post)}
              />
            ))}
          </ul>
        )}
        {list.hasNextPage ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground mx-auto my-2"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {list.isFetchingNextPage ? t("Loading…") : t("Load more")}
          </Button>
        ) : null}
      </div>
      {writing ? (
        <NewPost
          channelId={channelId}
          spot={{ server, channel, room: channel }}
          onClose={() => setWriting(false)}
          onOpened={onOpened}
        />
      ) : null}
    </div>
  );
}

function NewPost({
  channelId,
  spot: { server, channel },
  onClose,
  onOpened,
}: {
  channelId: string;
  spot: TDiscordSpot;
  onClose: () => void;
  onOpened: (chatId: string) => void;
}) {
  const [name, setName] = useState("");
  const [{ text, mentions }, setBody] = useState<{
    text: string;
    mentions: TDiscordMention[];
  }>({ text: "", mentions: [] });
  const [tags, setTags] = useState<string[]>([]);
  const start = useStartThread(channelId, channel.id);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const tagging = useTagging({
    place: { channelId, server, roomId: channel.id, recent: [] },
    value: text,
    mentions,
    textareaRef,
    onChange: (next, those) => setBody({ text: next, mentions: those }),
  });
  const isWhole =
    !!name.trim() && !!text.trim() && !(channel.needsTag && tags.length === 0);
  const save = () =>
    start.mutate(
      {
        name: name.trim(),
        content: text.trim(),
        mentions: stillIn(text, mentions),
        tags,
      },
      {
        onSuccess: ({ id }) => {
          onClose();
          onOpened(id);
        },
      },
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !start.isPending && onClose()}
    >
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("New post")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (isWhole && !start.isPending) save();
          }}
        >
          <Input
            autoFocus
            value={name}
            maxLength={DISCORD_TITLE_MAX}
            placeholder={t("Title")}
            aria-label={t("Title")}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="relative">
            {tagging.list}
            <Textarea
              ref={textareaRef}
              rows={5}
              value={text}
              maxLength={2000}
              placeholder={t("Message")}
              aria-label={t("Message")}
              onChange={(event) => {
                const { value, selectionStart } = event.target;
                setBody({ text: value, mentions });
                tagging.sync(value, selectionStart ?? value.length);
              }}
              onKeyDown={(event) => void tagging.onKeyDown(event)}
            />
          </div>
          {channel.tags.length > 0 ? (
            <div
              role="group"
              aria-label={t("Tags")}
              className="flex flex-wrap gap-1.5"
            >
              {channel.tags.map((tag) => {
                const isOn = tags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={isOn}
                    onClick={() =>
                      setTags(
                        isOn
                          ? tags.filter((id) => id !== tag.id)
                          : [...tags, tag.id].slice(-5),
                      )
                    }
                    className={cn(
                      "touch:h-9 focus-visible:ring-ring/50 inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none",
                      isOn
                        ? "border-foreground bg-accent font-medium"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tag.emoji ? <span aria-hidden>{tag.emoji}</span> : null}
                    {tag.name}
                  </button>
                );
              })}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={!isWhole || start.isPending}>
              {t("Publish")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
