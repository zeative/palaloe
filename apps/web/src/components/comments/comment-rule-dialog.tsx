"use client";

import {
  COMMENT_MESSAGE_MAX,
  type TCommentRule,
  type TCommentRuleRequest,
} from "@palaloe/contracts";
import { useId, useState } from "react";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useChannels } from "@/services/channels";
import { useCommentRuleActions, useInstagramPosts } from "@/services/comments";
import { cn } from "@/utils/classname";
import { PostPicture } from "./comment-rules";

const wordsIn = (text: string) =>
  text
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);

/** Which comment, and what it gets. */
export function CommentRuleDialog({
  rule,
  onClose,
}: {
  rule: TCommentRule | null;
  onClose: () => void;
}) {
  const uid = useId();
  const { data: channels = [] } = useChannels();
  const accounts = channels.filter(
    ({ type, connected, sample }) =>
      type === "INSTAGRAM" && connected && !sample,
  );
  const [picked, setPicked] = useState(rule?.channelId);
  const channelId = picked ?? accounts[0]?.id;
  const [postId, setPostId] = useState(rule?.post?.id ?? null);
  const [words, setWords] = useState(rule?.words.join(", ") ?? "");
  const [message, setMessage] = useState(rule?.message ?? "");
  const [reply, setReply] = useState(rule?.reply ?? "");
  const { save } = useCommentRuleActions();

  const send = () => {
    if (!channelId) return;
    const next: TCommentRuleRequest = {
      channelId,
      postId,
      words: wordsIn(words),
      message,
      reply,
    };
    save.mutate({ id: rule?.id, rule: next }, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <DialogHeader className="pb-0">
            <DialogTitle>When someone comments</DialogTitle>
          </DialogHeader>
          {accounts.length > 1 ? (
            <Segmented
              label="Account"
              value={channelId ?? ""}
              onChange={(id) => {
                setPicked(id);
                setPostId(null);
              }}
              options={accounts.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
            />
          ) : null}
          <PostPicker
            channelId={channelId}
            value={postId}
            kept={rule?.post ?? null}
            onChange={setPostId}
          />
          <Field
            id={`${uid}-words`}
            label="With one of these words"
            optional
            hint="Separate them with commas. Left empty, every comment counts."
          >
            <Input
              id={`${uid}-words`}
              value={words}
              placeholder="price, order, 🔥"
              onChange={(event) => setWords(event.target.value)}
            />
          </Field>
          <Field id={`${uid}-message`} label="They get this message">
            <Textarea
              id={`${uid}-message`}
              rows={4}
              value={message}
              maxLength={COMMENT_MESSAGE_MAX}
              placeholder="Hi! It's Rp 150.000 for 250 g. Shall I put one aside for you?"
              onChange={(event) => setMessage(event.target.value)}
            />
          </Field>
          <Field
            id={`${uid}-reply`}
            label="And this under the comment"
            optional
          >
            <Input
              id={`${uid}-reply`}
              value={reply}
              maxLength={300}
              placeholder="Check your DMs 💌"
              onChange={(event) => setReply(event.target.value)}
            />
          </Field>
          {save.error ? (
            <p role="alert" className="text-destructive text-sm">
              {save.error.message}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={save.isPending}
              disabled={!message.trim() || !channelId}
            >
              {rule ? "Save" : "Turn on"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PostPicker({
  channelId,
  value,
  kept,
  onChange,
}: {
  channelId: string | undefined;
  value: string | null;
  /** The one it is for now, which may be older than the latest. */
  kept: TCommentRule["post"];
  onChange: (id: string | null) => void;
}) {
  const { data: posts = [], isLoading, error } = useInstagramPosts(channelId);
  const all =
    kept && !posts.some(({ id }) => id === kept.id) ? [kept, ...posts] : posts;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">On</legend>
      <div className="custom-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pt-1 pb-2">
        {[null, ...all].map((post) => {
          const isPicked = value === (post?.id ?? null);
          return (
            <button
              key={post?.id ?? "any"}
              type="button"
              aria-pressed={isPicked}
              title={post?.caption || undefined}
              onClick={() => onChange(post?.id ?? null)}
              className={cn(
                "focus-visible:ring-ring/50 flex w-18 shrink-0 flex-col items-center gap-1 rounded-xl text-xs focus-visible:ring-2 focus-visible:outline-none",
                isPicked ? "font-medium" : "text-muted-foreground",
              )}
            >
              <PostPicture
                post={post}
                className={cn(
                  "size-18",
                  isPicked && "ring-foreground ring-2 ring-offset-2",
                )}
              />
              <span className="w-full truncate text-center">
                {post ? post.caption || "Post" : "Any post"}
              </span>
            </button>
          );
        })}
        {isLoading
          ? [0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="size-18 shrink-0 rounded-xl" />
            ))
          : null}
      </div>
      {error ? (
        <p className="text-muted-foreground text-xs">
          The posts couldn&apos;t be loaded. {error.message}
        </p>
      ) : null}
    </fieldset>
  );
}
