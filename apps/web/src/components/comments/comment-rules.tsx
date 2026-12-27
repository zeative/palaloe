"use client";

import type { TCommentRule, TInstagramPost } from "@palaloe/contracts";
import { useState } from "react";
import { AccountTag } from "@/components/account-tag";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import {
  ConnectFirst,
  useHasAccount,
} from "@/components/onboarding/connect-first";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useCommentRuleActions, useCommentRules } from "@/services/comments";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";
import { CommentRuleDialog } from "./comment-rule-dialog";

/** Instagram: each rule as what happens, a comment and the message it gets. */
export function CommentRules() {
  const { data: rules, isError, refetch } = useCommentRules();
  const hasAccount = useHasAccount("instagram");
  const [editing, setEditing] = useState<TCommentRule | "new" | null>(null);
  const [removing, setRemoving] = useState<TCommentRule | null>(null);
  const { remove } = useCommentRuleActions();
  const add = (
    <Button size="sm" onClick={() => setEditing("new")}>
      <Icon icon="solar:add-linear" aria-hidden />
      New
    </Button>
  );

  return (
    <Page actions={rules?.length ? add : null}>
      {hasAccount === false ? (
        <ConnectFirst channel="instagram" />
      ) : isError && !rules ? (
        <ErrorState title="Couldn't load them" onRetry={() => void refetch()} />
      ) : !rules ? (
        <div className="mx-auto flex w-full max-w-[47rem] flex-col gap-3 px-(--gutter) pt-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : rules.length === 0 ? (
        <EmptyState
          icon={<Icon icon="solar:chat-square-like-bold-duotone" aria-hidden />}
          title="Answer comments with a message"
          description="Someone writes “price?” under a post, and gets a DM with the answer."
          secondary={add}
          className="flex-1"
        />
      ) : (
        <ul className="mx-auto flex w-full max-w-[47rem] flex-col gap-3 px-(--gutter) pt-3 pb-12">
          {rules.map((rule) => (
            <Rule
              key={rule.id}
              rule={rule}
              onEdit={() => setEditing(rule)}
              onRemove={() => setRemoving(rule)}
            />
          ))}
        </ul>
      )}
      {editing ? (
        <CommentRuleDialog
          rule={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Delete this one?"
        description="Whoever comments gets no message any more. The chats it started stay."
        confirmLabel="Delete"
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, { onSettled: () => setRemoving(null) });
        }}
      />
    </Page>
  );
}

function Rule({
  rule,
  onEdit,
  onRemove,
}: {
  rule: TCommentRule;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { turn } = useCommentRuleActions();
  const { id, post, words, message, reply, isActive, sent, problem } = rule;
  return (
    <li className="group rounded-2xl border">
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Change: ${words.join(", ") || "any comment"}`}
        className={cn(
          "focus-visible:ring-ring/50 grid w-full items-center gap-x-4 gap-y-3 rounded-t-2xl p-4 text-left transition-opacity focus-visible:ring-2 focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_1.25rem_minmax(0,1.4fr)]",
          !isActive && "opacity-50",
        )}
      >
        <span className="flex min-w-0 items-center gap-3">
          <PostPicture post={post} className="size-12" />
          <span className="flex min-w-0 flex-col items-start gap-1.5">
            <span className="flex flex-wrap gap-1">
              {words.length > 0 ? (
                words.map((word) => (
                  <span
                    key={word}
                    className="bg-muted rounded-2xl rounded-bl-md px-2.5 py-1 text-sm"
                  >
                    {word}
                  </span>
                ))
              ) : (
                <span className="text-sm font-medium">Any comment</span>
              )}
            </span>
            <span className="text-muted-foreground max-w-full truncate text-xs">
              {post ? post.caption || "One post" : "On any post"}
            </span>
          </span>
        </span>
        <Icon
          icon="solar:arrow-right-linear"
          className="text-subtle-foreground size-4 max-sm:rotate-90"
          aria-hidden
        />
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="bg-brand-soft line-clamp-3 w-fit max-w-full rounded-2xl rounded-br-md px-3 py-1.5 text-sm break-words whitespace-pre-wrap">
            {message}
          </span>
          {reply ? (
            <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
              <Icon
                icon="solar:chat-square-line-linear"
                className="size-3.5 shrink-0"
                aria-hidden
              />
              <span className="truncate">{reply}</span>
            </span>
          ) : null}
        </span>
      </button>
      <div className="flex h-11 items-center gap-2 border-t px-4 text-xs">
        <AccountTag accountId={rule.channelId} />
        {problem ? (
          <span
            className="text-destructive min-w-0 flex-1 truncate"
            title={problem}
          >
            {problem}
          </span>
        ) : (
          <span className="text-muted-foreground flex-1 tabular-nums">
            {sent > 0 ? `${nf.format(sent)} sent` : "None sent yet"}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Delete"
          title="Delete"
          className="text-muted-foreground"
          onClick={onRemove}
        >
          <Icon icon="solar:trash-bin-minimalistic-linear" aria-hidden />
        </Button>
        <Switch
          checked={isActive}
          aria-label={isActive ? "Turn off" : "Turn on"}
          onCheckedChange={(on) => turn.mutate({ id, isActive: on })}
        />
      </div>
    </li>
  );
}

/** A post by its picture; any post, by none in particular. */
export function PostPicture({
  post,
  className,
}: {
  post: TInstagramPost | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground grid shrink-0 place-items-center overflow-hidden rounded-xl",
        className,
      )}
    >
      {post?.picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.picture}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
        />
      ) : (
        <Icon
          icon={post ? "solar:gallery-linear" : "solar:gallery-wide-linear"}
          className="size-5"
          aria-hidden
        />
      )}
    </span>
  );
}
