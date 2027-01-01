"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BarButton, SelectionBar, SortMenus } from "@/components/selection-bar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TSelection } from "@/hooks/use-selection";
import { said, t, tn } from "@/i18n";
import { useChangeMany } from "@/services/contacts";
import {
  type TChat,
  type THandling,
  putHandling,
  putRead,
} from "@/services/inbox";
import { patchChat, refreshLists } from "@/services/inbox/cache";
import { useAuth, useMay } from "@/stores/auth";
import type { TApiError } from "@/utils/api";
import { inTurns } from "@/utils/in-turns";
import { aiOff } from "./channels";
import { useTeam } from "./handler";

/** One thing done with many chats: what the menu of each of them has. */
export function ChatsSelection({
  selection,
  chats,
  className,
}: {
  selection: TSelection;
  chats: TChat[];
  className?: string;
}) {
  const client = useQueryClient();
  const { user } = useAuth();
  const may = useMay();
  const sort = useChangeMany();
  const [isBusy, setIsBusy] = useState(false);
  const chosen = chats.filter(({ id }) => selection.has(id));
  const unread = chosen.filter(({ unreadCount }) => unreadCount > 0);
  const open = chosen.filter(({ status }) => status !== "RESOLVED");
  const forAi = chosen.filter(
    (chat) => chat.status !== "AI_HANDLED" && !aiOff(chat),
  );
  const people = [
    ...new Set(
      chosen.flatMap(({ contact }) =>
        contact && !contact.isGroup ? contact.id : [],
      ),
    ),
  ];
  // Whoever works in every channel these are from.
  const team = useTeam().filter(({ channels }) =>
    chosen.every(({ channelId }) => channels?.includes(channelId) ?? true),
  );

  const all = async (
    those: TChat[],
    work: (chat: TChat) => Promise<unknown>,
    now: (chat: TChat) => Partial<TChat>,
  ) => {
    setIsBusy(true);
    for (const chat of those) patchChat(client, chat.id, now(chat));
    const { done, errors } = await inTurns(those, work);
    refreshLists(client);
    setIsBusy(false);
    if (errors.length > 0) {
      toast.error(
        t("{n} did not work: {reason}", {
          n: errors.length,
          reason: said((errors[0] as TApiError).message),
        }),
      );
    }
    return done;
  };
  const hand = async (those: TChat[], handling: (chat: TChat) => THandling) => {
    const done = await all(
      those,
      (chat) => putHandling(chat.id, handling(chat)),
      handling,
    );
    if (done > 0)
      toast.success(tn(done, "{n} chat changed", "{n} chats changed"));
    selection.clear();
  };

  return (
    <SelectionBar
      count={chosen.length}
      onClear={selection.clear}
      isBusy={isBusy || sort.isPending}
      more={
        selection.hasAll
          ? undefined
          : { label: t("All"), onClick: selection.takeAll }
      }
      className={className}
    >
      <BarButton
        icon="solar:check-read-linear"
        label={t("Mark as read")}
        disabled={unread.length === 0}
        onClick={() =>
          void all(
            unread,
            ({ id }) => putRead(id),
            () => ({ unreadCount: 0 }),
          )
        }
      />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <BarButton
            icon="solar:users-group-rounded-linear"
            label={t("Assign to")}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-80 w-48 overflow-y-auto"
        >
          {forAi.length > 0 ? (
            <>
              <DropdownMenuItem
                onSelect={() =>
                  void hand(forAi, () => ({ status: "AI_HANDLED" }))
                }
              >
                <Icon
                  icon="solar:sparkles-linear"
                  className="size-4"
                  aria-hidden
                />
                {t("Let the AI reply")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {[{ id: null, fullName: t("Nobody yet") }, ...team].map((one) => (
            <DropdownMenuItem
              key={one.id ?? ""}
              onSelect={() =>
                void hand(chosen, ({ status }) => ({
                  // With someone from now on, and no longer with the AI.
                  status: one.id ? "AGENT_HANDLED" : status,
                  assignedTo: one.id,
                }))
              }
            >
              <span className="truncate">
                {one.id === user.id
                  ? t("{name} (you)", { name: one.fullName })
                  : one.fullName}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {may("contacts", "edit") && people.length > 0 ? (
        <SortMenus
          onSort={(change) =>
            sort.mutate(
              { ids: people, count: people.length, change },
              { onSuccess: () => toast.success(t("Saved")) },
            )
          }
        />
      ) : null}
      <BarButton
        icon="solar:check-circle-linear"
        label={t("End chats")}
        disabled={open.length === 0}
        onClick={() => void hand(open, () => ({ status: "RESOLVED" }))}
      />
    </SelectionBar>
  );
}
