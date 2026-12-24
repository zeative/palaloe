"use client";

import { Icon } from "@iconify/react";
import { contactLabelName } from "@/components/contact-label-badge";
import { PLATFORM_META } from "@/constants/platforms";
import type { TChat } from "@/services/inbox";
import { cn } from "@/utils/classname";
import { ContactAvatar } from "./contact-avatar";
import { formatListTime, formatWait } from "./format";
import { type TAgentName, summaryOf } from "./message";

const CORNER = {
  AI_HANDLED: {
    label: "AI replying",
    icon: "lucide:sparkles",
    className: "bg-brand text-brand-foreground",
  },
  ESCALATED: {
    label: "Escalated",
    icon: "lucide:triangle-alert",
    className: "bg-destructive text-destructive-foreground",
  },
  RESOLVED: {
    label: "Ended",
    icon: "lucide:check",
    className: "bg-muted text-muted-foreground",
  },
} as const;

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
        "bg-brand text-brand-foreground grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

/** One chat in the list: who, what they last said, and whether it needs you. */
export function ConversationRow({
  chat,
  showChannel,
  agentName = () => "You",
  active,
  onOpen,
}: {
  chat: TChat;
  /** In the inbox of every channel, each row says which one it is from. */
  showChannel: boolean;
  agentName?: TAgentName;
  active: boolean;
  onOpen: () => void;
}) {
  const name = chat.contact?.name ?? "Unknown";
  const last = chat.messages[0];
  const corner = chat.status === "AGENT_HANDLED" ? null : CORNER[chat.status];
  // A chat the AI is answering is not waiting on anyone, nor is an ended one.
  const waiting =
    last?.sender === "USER" &&
    chat.status !== "AI_HANDLED" &&
    chat.status !== "RESOLVED";
  const preview = last ? summaryOf(last) : "";
  const { label: channelLabel, logo } = PLATFORM_META[chat.platform];

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={cn(
        "focus-visible:ring-sidebar-ring/70 grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg px-2 py-[7px] text-left transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none",
        active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60",
      )}
    >
      <span className="relative">
        <ContactAvatar name={name} src={chat.contact?.avatarUrl} />
        {corner ? (
          <span
            title={corner.label}
            className={cn(
              "ring-sidebar absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full ring-2",
              corner.className,
            )}
          >
            <Icon icon={corner.icon} className="size-2.5" aria-hidden />
            <span className="sr-only">{corner.label}</span>
          </span>
        ) : null}
      </span>

      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          {showChannel ? (
            <Icon
              icon={logo}
              className="size-3 shrink-0"
              aria-label={channelLabel}
            />
          ) : null}
          <span
            className={cn(
              "truncate text-sm leading-[1.15rem]",
              waiting || chat.unreadCount > 0 ? "font-semibold" : "font-medium",
            )}
          >
            {name}
          </span>
        </span>
        <span
          className={cn(
            "truncate text-xs leading-[1.05rem]",
            waiting ? "text-muted-foreground" : "text-subtle-foreground",
          )}
        >
          {last && last.sender !== "USER" && preview
            ? last.sender === "AI"
              ? "AI: "
              : `${agentName(last.senderUserId)}: `
            : null}
          {preview || "No messages yet"}
        </span>
      </span>

      <span className="flex flex-col items-end gap-1 self-start pt-0.5">
        <span
          title={
            waiting && last
              ? `Waiting for a reply since ${formatListTime(last.createdAt)}`
              : undefined
          }
          className={cn(
            "text-2xs leading-4 whitespace-nowrap tabular-nums",
            waiting ? "text-brand-text font-medium" : "text-subtle-foreground",
          )}
        >
          {last
            ? waiting
              ? formatWait(last.createdAt)
              : formatListTime(last.createdAt)
            : null}
        </span>
        <span className="flex h-4 items-center gap-1.5">
          {chat.contact?.label ? (
            <span className="text-subtle-foreground text-[10px] leading-none font-medium whitespace-nowrap">
              {contactLabelName(chat.contact.label)}
            </span>
          ) : null}
          <UnreadCount count={chat.unreadCount} />
        </span>
      </span>
    </button>
  );
}
