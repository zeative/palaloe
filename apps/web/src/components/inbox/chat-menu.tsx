"use client";

import Link from "next/link";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { StageBadge } from "@/components/labels";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { t } from "@/i18n";
import { type TChat, useMarkRead, useSetHandling } from "@/services/inbox";
import { useSortContact, useStages } from "@/services/labels";
import { useAuth, useMay } from "@/stores/auth";
import { addressOf, aiOff } from "./channels";
import { useHandler, useTeamAt } from "./handler";

/** Right-click, or hold, a chat in the list: what its own page can do with it. */
export function ChatMenu({
  chat,
  onSelect,
  children,
}: {
  chat: TChat;
  /** Begins to choose several, with this one. */
  onSelect?: () => void;
  children: React.ReactNode;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        {/* Only while it is open: a list has a hundred of them. */}
        <Items chat={chat} onSelect={onSelect} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

const Mark = ({ icon }: { icon: string }) => (
  <Icon icon={icon} className="size-4" aria-hidden />
);
const Now = () => (
  <Icon
    icon="solar:check-linear"
    className="ml-auto size-3.5"
    aria-label={t("Now")}
  />
);

function Items({ chat, onSelect }: { chat: TChat; onSelect?: () => void }) {
  const { user } = useAuth();
  const may = useMay();
  const team = useTeamAt(chat.channelId);
  const stages = useStages();
  const { kind } = useHandler(chat);
  const { mutate: setHandling } = useSetHandling(chat);
  const { mutate: markRead } = useMarkRead();
  const { mutate: sortContact } = useSortContact();
  const { contact, status, assignedTo } = chat;
  const canReply = may("inbox", "edit");
  const canSort = may("contacts", "edit") && contact && !contact.isGroup;
  const address = contact?.isGroup ? undefined : addressOf(chat);
  const stage = contact?.stageId ?? null;

  const end = () => {
    setHandling({ status: "RESOLVED" });
    // Said at once: the menu is gone by the time the API has answered.
    toast.success(t("Chat ended"), {
      action: {
        label: t("Undo"),
        onClick: () => setHandling({ status, assignedTo }),
      },
    });
  };
  const copy = () =>
    navigator.clipboard
      .writeText(address ?? "")
      .then(() => toast.success(t("Copied")))
      .catch(() => toast.error(t("Couldn't copy it")));

  return (
    <>
      {/* A phone has one tab in sight. */}
      <ContextMenuItem asChild className="touch:hidden">
        <a href={`/inbox?chat=${chat.id}`} target="_blank" rel="noreferrer">
          <Mark icon="solar:arrow-right-up-linear" />
          {t("Open in a new tab")}
        </a>
      </ContextMenuItem>
      {onSelect ? (
        <ContextMenuItem onSelect={onSelect}>
          <Mark icon="solar:check-square-linear" />
          {t("Select")}
        </ContextMenuItem>
      ) : null}
      {canReply && chat.unreadCount > 0 ? (
        <ContextMenuItem onSelect={() => markRead(chat.id)}>
          <Mark icon="solar:check-read-linear" />
          {t("Mark as read")}
        </ContextMenuItem>
      ) : null}
      {canReply ? (
        <>
          <ContextMenuSeparator
            className={
              chat.unreadCount > 0 || onSelect ? undefined : "touch:hidden"
            }
          />
          {kind === "mine" ? null : (
            <ContextMenuItem
              onSelect={() =>
                setHandling({ status: "AGENT_HANDLED", assignedTo: user.id })
              }
            >
              <Mark icon="solar:user-rounded-linear" />
              {kind === "ended" ? t("Reopen") : t("Take over")}
            </ContextMenuItem>
          )}
          {kind !== "ai" && !aiOff(chat) ? (
            <ContextMenuItem
              onSelect={() => setHandling({ status: "AI_HANDLED" })}
            >
              <Mark icon="solar:sparkles-linear" />
              {t("Let the AI reply")}
            </ContextMenuItem>
          ) : null}
          {team.length > 1 ? (
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <Mark icon="solar:users-group-rounded-linear" />
                {t("Assign to")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="max-h-80 w-48 overflow-y-auto">
                {[{ id: null, fullName: t("Nobody yet") }, ...team].map(
                  (one) => (
                    <ContextMenuItem
                      key={one.id ?? ""}
                      onSelect={() =>
                        setHandling({ status, assignedTo: one.id })
                      }
                    >
                      <span className="truncate">
                        {one.id === user.id
                          ? t("{name} (you)", { name: one.fullName })
                          : one.fullName}
                      </span>
                      {one.id === (assignedTo ?? null) ? <Now /> : null}
                    </ContextMenuItem>
                  ),
                )}
              </ContextMenuSubContent>
            </ContextMenuSub>
          ) : null}
        </>
      ) : null}
      {canSort && stages.length > 0 ? (
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Mark icon="solar:flag-linear" />
            {t("Stage")}
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="max-h-80 w-48 overflow-y-auto">
            {stages.map(({ id }) => (
              <ContextMenuItem
                key={id}
                onSelect={() =>
                  id !== stage && sortContact({ id: contact.id, stageId: id })
                }
              >
                <StageBadge id={id} />
                {id === stage ? <Now /> : null}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
      ) : null}
      {address || canSort ? <ContextMenuSeparator /> : null}
      {address ? (
        <ContextMenuItem onSelect={() => void copy()}>
          <Mark icon="solar:copy-linear" />
          <span className="truncate">{t("Copy {address}", { address })}</span>
        </ContextMenuItem>
      ) : null}
      {canSort ? (
        <ContextMenuItem asChild>
          <Link href={`/contacts/${contact.id}`}>
            <Mark icon="solar:user-rounded-linear" />
            {t("Open contact")}
          </Link>
        </ContextMenuItem>
      ) : null}
      {canReply && status !== "RESOLVED" ? (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={end}>
            <Mark icon="solar:check-circle-linear" />
            {t("End chat")}
          </ContextMenuItem>
        </>
      ) : null}
    </>
  );
}
