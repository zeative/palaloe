"use client";

import type { TAutomation } from "@palaloe/contracts";
import { useState } from "react";
import { AddButton } from "@/components/add-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState, Starters } from "@/components/empty-state";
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
import { CHANNEL_PLATFORM } from "@/constants/platforms";
import { t, tn } from "@/i18n";
import { useAutomationActions, useAutomations } from "@/services/automations";
import { useChannels } from "@/services/channels";
import type { TChannel } from "@/stores/channel";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { AutomationEditor } from "./editor";
import {
  ActionLine,
  ConditionLine,
  type TDraft,
  TRIGGERS,
  starters,
} from "./parts";

const COLUMN = "mx-auto flex w-full max-w-[52rem] flex-col gap-3 px-(--gutter)";
/** Named by its place, before anything is picked. */
const fresh = (channel?: TChannel): TDraft => ({
  trigger: channel ? "comment" : "message",
  conditions: [],
  actions: [{ type: "message", text: "" }],
});

/**
 * Each one as what happens: this, then that. With a channel, only what answers
 * the comments there.
 */
export function Automations({
  channel,
}: {
  channel?: "instagram" | "facebook" | "tiktok";
}) {
  const { data, isError, refetch } = useAutomations();
  const { data: accounts = [] } = useChannels();
  const hasAccount = useHasAccount(channel ?? "whatsapp");
  const [editing, setEditing] = useState<{
    id?: string;
    draft: TDraft;
    posts: TAutomation["posts"];
    people: TAutomation["people"];
  } | null>(null);
  const [removing, setRemoving] = useState<TAutomation | null>(null);
  const { remove } = useAutomationActions();

  const platform = channel && CHANNEL_PLATFORM[channel];
  const isHere = ({ trigger, conditions }: TAutomation) => {
    if (!platform) return true;
    if (trigger !== "comment") return false;
    // Those that name accounts, and none of this platform, are for elsewhere.
    const named = conditions.flatMap((one) =>
      !one.is
        ? []
        : one.field === "account"
          ? one.values
          : one.field === "post"
            ? one.values.map((post) => post.channelId)
            : [],
    );
    return (
      named.length === 0 ||
      named.some((id) =>
        accounts.some((one) => one.id === id && one.type === platform),
      )
    );
  };
  const all = data?.filter(isHere);
  const open = (draft: TDraft) => setEditing({ draft, posts: [], people: [] });
  const add = () => open(fresh(channel));
  const examples = starters().filter(
    ({ draft }) => !channel || draft.trigger === "comment",
  );

  return (
    <Page
      actions={
        all?.length ? (
          <AddButton onClick={add}>{t("New automation")}</AddButton>
        ) : null
      }
    >
      {channel && hasAccount === false ? (
        <ConnectFirst channel={channel} />
      ) : isError && !data ? (
        <ErrorState
          title={t("Couldn't load them")}
          onRetry={() => void refetch()}
        />
      ) : !all ? (
        <div className={cn(COLUMN, "pt-4")}>
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          icon={
            <Icon
              icon={
                channel
                  ? "solar:chat-square-like-bold-duotone"
                  : "solar:routing-2-bold-duotone"
              }
              aria-hidden
            />
          }
          title={
            channel ? t("Answer comments with a DM") : t("No automations yet")
          }
          action={{ label: t("New automation"), onClick: add }}
        >
          <Starters
            title={t("Or start from one")}
            items={examples}
            onPick={({ draft }) => open(draft)}
          />
        </EmptyState>
      ) : (
        <ul className={cn(COLUMN, "pt-3 pb-12")}>
          {all.map((one) => (
            <Card
              key={one.id}
              automation={one}
              onEdit={() =>
                setEditing({
                  id: one.id,
                  draft: one,
                  posts: one.posts,
                  people: one.people,
                })
              }
              onRemove={() => setRemoving(one)}
            />
          ))}
        </ul>
      )}
      {editing ? (
        <AutomationEditor
          key={editing.id ?? "new"}
          {...editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(isOpen) => !isOpen && setRemoving(null)}
        title={t("Delete this one?")}
        confirmLabel={t("Delete")}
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

function Card({
  automation,
  onEdit,
  onRemove,
}: {
  automation: TAutomation;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const canEdit = useCanEdit();
  const { turn } = useAutomationActions();
  const {
    id,
    trigger,
    conditions,
    actions,
    posts,
    people,
    isActive,
    runs,
    problem,
  } = automation;
  const { icon, label } = TRIGGERS()[trigger];
  return (
    <li className="group hover:border-input rounded-2xl border transition-colors">
      <button
        type="button"
        onClick={onEdit}
        disabled={!canEdit}
        aria-label={canEdit ? t("Change: {name}", { name: label }) : label}
        className={cn(
          "focus-visible:ring-ring/50 grid w-full items-center gap-x-4 gap-y-3 rounded-t-2xl p-4 text-left transition-opacity focus-visible:ring-2 focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_1.25rem_minmax(0,1.3fr)]",
          !isActive && "opacity-50",
        )}
      >
        <span className="flex min-w-0 items-start gap-3">
          <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-xl">
            <Icon icon={icon} className="size-[1.125rem]" aria-hidden />
          </span>
          <span className="flex min-w-0 flex-col gap-1.5 pt-1.5">
            <span className="text-sm leading-6 font-medium">{label}</span>
            {conditions.map((one) => (
              <ConditionLine key={one.field} one={one} posts={posts} />
            ))}
          </span>
        </span>
        <Icon
          icon="solar:arrow-right-linear"
          className="text-subtle-foreground size-4 max-sm:rotate-90"
          aria-hidden
        />
        <span className="flex min-w-0 flex-col gap-2">
          {actions.map((one) => (
            <ActionLine key={one.type} one={one} people={people} />
          ))}
        </span>
      </button>
      <div className="flex h-10 items-center gap-1 border-t pr-3 pl-4 text-xs max-md:h-13 max-md:gap-2">
        {problem ? (
          <span
            className="text-destructive min-w-0 flex-1 truncate"
            title={problem}
          >
            {problem}
          </span>
        ) : (
          <span className="text-subtle-foreground flex-1 tabular-nums">
            {runs > 0
              ? tn(runs, "Ran {n} time", "Ran {n} times")
              : t("Hasn't run yet")}
          </span>
        )}
        {canEdit ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("Delete")}
            title={t("Delete")}
            className="text-muted-foreground"
            onClick={onRemove}
          >
            <Icon icon="solar:trash-bin-minimalistic-linear" aria-hidden />
          </Button>
        ) : null}
        <Switch
          checked={isActive}
          aria-label={isActive ? t("Turn off") : t("Turn on")}
          onCheckedChange={(on) => turn.mutate({ id, isActive: on })}
        />
      </div>
    </li>
  );
}
