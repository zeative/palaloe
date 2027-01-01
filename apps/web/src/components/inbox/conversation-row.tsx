"use client";

import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { t } from "@/i18n";
import type { TChat, TChatMessage } from "@/services/inbox";
import { cn } from "@/utils/classname";
import { ChatAvatar } from "./chat-avatar";
import { formatListTime, formatWait } from "./format";
import { Delivery, type TAgentName, summaryOf } from "./message";
import { type TSelection, isPicking } from "@/hooks/use-selection";

/** How many customer messages nobody has opened or answered. */
export function UnreadCount({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "bg-brand text-brand-foreground text-2xs grid h-4.5 min-w-4.5 place-items-center rounded-full px-1.5 leading-none font-semibold tabular-nums",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {t("unread")}</span>
    </span>
  );
}

const isYours = ({ sender }: TChatMessage) => sender !== "USER";

/** Before what was last said, unless it is the customer whose row it is. */
function whoSaid(
  { sender, senderUserId, authorName }: TChatMessage,
  agentName: TAgentName,
) {
  if (sender === "AI") return "AI: ";
  // Ticks say it went out from here; only a colleague needs a name.
  if (sender === "AGENT") {
    const name = senderUserId && agentName(senderUserId);
    return !name || name === t("You") ? null : `${name}: `;
  }
  return authorName ? `${authorName}: ` : null;
}

/** Over their face: whether it is chosen, or that it can be. */
const Tick = ({ isOn, isShown }: { isOn: boolean; isShown: boolean }) => (
  <span
    aria-hidden
    className={cn(
      "absolute inset-0 grid place-items-center rounded-full transition-opacity duration-(--duration-fast)",
      isOn
        ? "bg-foreground text-background"
        : "bg-sidebar/80 text-muted-foreground backdrop-blur-[2px]",
      isShown
        ? "opacity-100"
        : "opacity-0 [@media(hover:hover)]:[[data-pick]:hover>&]:opacity-100",
    )}
  >
    {isOn ? (
      <Icon icon="solar:check-linear" className="size-5" />
    ) : (
      <span className="border-subtle-foreground size-5 rounded-full border-[1.5px]" />
    )}
  </span>
);

/** One chat in the list: who, what they last said, and whether it needs you. */
export function ConversationRow({
  chat,
  showChannel,
  showAccount,
  agentName = () => t("You"),
  active,
  selection,
  onOpen,
  ...props
}: Omit<React.ComponentProps<"button">, "onClick" | "className"> & {
  chat: TChat;
  /** In the inbox of every channel, each row says which one it is from. */
  showChannel: boolean;
  /** And which account, unless the list is of one. */
  showAccount: boolean;
  agentName?: TAgentName;
  active: boolean;
  /** Left out for whoever may not answer. */
  selection?: TSelection;
  onOpen: () => void;
}) {
  const name = chat.contact?.name ?? t("Unknown");
  const last = chat.messages[0];
  const isGroup = chat.contact?.isGroup;
  // A chat the AI is answering is not waiting on anyone, nor is an ended one,
  // nor a group: people there talk to each other.
  const waiting =
    last?.sender === "USER" &&
    !isGroup &&
    chat.status !== "AI_HANDLED" &&
    chat.status !== "RESOLVED";
  const preview = last ? summaryOf(last) : "";
  const ended = chat.status === "RESOLVED";
  const isChoosing = !!selection?.isOn;
  const isChosen = !!selection?.has(chat.id);

  return (
    <button
      type="button"
      {...props}
      onClick={(event) =>
        selection && (isChoosing || isPicking(event))
          ? selection.toggle(chat.id, event.shiftKey)
          : onOpen()
      }
      aria-current={active ? "true" : undefined}
      aria-pressed={isChoosing ? isChosen : undefined}
      className={cn(
        "group/chat focus-visible:ring-sidebar-ring/50 active:bg-sidebar-accent grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-2.5 py-2.5 text-left transition-[background-color,box-shadow] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
        isChoosing && "select-none",
        isChosen
          ? "bg-sidebar-accent"
          : active
            ? "bg-background shadow-lift dark:bg-sidebar-accent"
            : "data-[state=open]:bg-sidebar-accent/60 hover:bg-sidebar-accent/60",
      )}
    >
      <span data-pick className="relative grid place-items-center">
        <ChatAvatar
          name={name}
          src={chat.contact?.avatarUrl}
          isGroup={isGroup}
          from={
            showChannel
              ? {
                  type: chat.platform,
                  externalChannelId: chat.channel?.externalChannelId,
                }
              : undefined
          }
          size={44}
          className="max-md:size-13! max-md:text-lg!"
          ring={active ? "ring-background dark:ring-sidebar-accent" : undefined}
        />
        {selection ? <Tick isOn={isChosen} isShown={isChoosing} /> : null}
      </span>

      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          {showAccount ? <AccountTag accountId={chat.channelId} /> : null}
          <span
            className={cn(
              "truncate text-[0.875rem] leading-5 max-md:text-base max-md:leading-6",
              waiting || chat.unreadCount > 0 ? "font-semibold" : "font-medium",
              ended && "text-muted-foreground font-normal",
            )}
          >
            {name}
          </span>
        </span>
        <span
          className={cn(
            "flex min-w-0 items-center gap-1 text-[0.8125rem] leading-5 max-md:text-[0.9375rem]",
            waiting || chat.unreadCount > 0
              ? "text-muted-foreground"
              : "text-subtle-foreground",
          )}
        >
          {last && isYours(last) ? (
            <Delivery msg={last} className="-mr-0.5" />
          ) : null}
          <span className="truncate">
            {last && preview ? whoSaid(last, agentName) : null}
            {preview || t("No messages yet")}
          </span>
        </span>
      </span>

      <span className="flex flex-col items-end gap-0.5">
        <span
          title={
            waiting && last
              ? t("Waiting for a reply since {time}", {
                  time: formatListTime(last.createdAt),
                })
              : undefined
          }
          className={cn(
            "text-xs leading-5 whitespace-nowrap tabular-nums",
            waiting ? "text-brand-text font-medium" : "text-subtle-foreground",
          )}
        >
          {last
            ? waiting
              ? formatWait(last.createdAt)
              : formatListTime(last.createdAt)
            : null}
        </span>
        <span className="flex h-5 items-center gap-1">
          {chat.status === "ESCALATED" ? (
            <Icon
              icon="solar:danger-circle-bold"
              className="text-destructive size-4"
              aria-label={t("Escalated")}
            />
          ) : ended ? (
            <Icon
              icon="solar:check-circle-linear"
              className="text-subtle-foreground size-3.5"
              aria-label={t("Ended")}
            />
          ) : null}
          <UnreadCount count={chat.unreadCount} />
        </span>
      </span>
    </button>
  );
}
