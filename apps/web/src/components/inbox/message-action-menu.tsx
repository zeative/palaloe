"use client";

import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export type MessageMenuActions = {
  canReply: boolean;
  canReact: boolean;
  activeEmoji?: string;
  copyText?: string;
  /** Where it stands on the platform, for everyone to read. */
  link?: { href: string; channel: string };
  onReply: () => void;
  onReact: (emoji: string) => void;
  /** For the AI's replies: opens the form to write a better answer. */
  onCorrect?: () => void;
  /** In a channel of Discord: a thread on it. */
  onThread?: () => void;
  /** For ours, while WhatsApp still lets them be changed, or taken back. */
  onEdit?: () => void;
  onDelete?: () => void;
};

const MENU_CONTENT_CLASS = "min-w-52";

function MenuBody({
  actions,
  Item,
  Separator,
}: {
  actions: MessageMenuActions;
  Item: typeof ContextMenuItem | typeof DropdownMenuItem;
  Separator: typeof ContextMenuSeparator | typeof DropdownMenuSeparator;
}) {
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(actions.copyText || "");
      toast.success(t("Message copied"));
    } catch {
      toast.error(t("Couldn't copy the message"));
    }
  };

  return (
    <>
      {actions.canReact && (
        <>
          <div className="flex items-center justify-between gap-0.5">
            {QUICK_REACTIONS.map((emoji) => (
              <Item
                key={emoji}
                onSelect={() =>
                  actions.onReact(actions.activeEmoji === emoji ? "" : emoji)
                }
                className={cn(
                  "flex size-8 cursor-pointer items-center justify-center rounded-md p-0 text-lg leading-none",
                  actions.activeEmoji === emoji && "bg-brand-soft",
                )}
              >
                {emoji}
              </Item>
            ))}
          </div>
          {(actions.canReply || actions.onCorrect || !!actions.copyText) && (
            <Separator className="my-1" />
          )}
        </>
      )}
      {actions.canReply && (
        <Item onSelect={actions.onReply}>
          <Icon icon="solar:reply-linear" className="size-4" aria-hidden />
          {t("Reply")}
        </Item>
      )}
      {actions.onThread && (
        <Item onSelect={actions.onThread}>
          <Icon
            icon="solar:hashtag-chat-linear"
            className="size-4"
            aria-hidden
          />
          {t("Start a thread")}
        </Item>
      )}
      {actions.onCorrect && (
        <Item onSelect={actions.onCorrect}>
          <Icon icon="solar:pen-2-linear" className="size-4" aria-hidden />
          {t("Correct answer")}
        </Item>
      )}
      {!!actions.copyText && (
        <Item onSelect={handleCopy}>
          <Icon icon="solar:copy-linear" className="size-4" aria-hidden />
          {t("Copy")}
        </Item>
      )}
      {actions.link && (
        <Item asChild>
          <a href={actions.link.href} target="_blank" rel="noreferrer">
            <Icon
              icon="solar:square-top-down-linear"
              className="size-4"
              aria-hidden
            />
            {t("Open in {channel}", { channel: actions.link.channel })}
          </a>
        </Item>
      )}
      {actions.onEdit && (
        <Item onSelect={actions.onEdit}>
          <Icon icon="solar:pen-linear" className="size-4" aria-hidden />
          {t("Edit")}
        </Item>
      )}
      {actions.onDelete && (
        <>
          <Separator className="my-1" />
          <Item
            onSelect={actions.onDelete}
            className="text-destructive focus:text-destructive"
          >
            <Icon
              icon="solar:trash-bin-minimalistic-linear"
              className="size-4"
              aria-hidden
            />
            {t("Delete for everyone")}
          </Item>
        </>
      )}
    </>
  );
}

/**
 * Wraps a message so right-click opens a context menu
 * (quick reaction row + Reply + Copy).
 */
export function MessageContextMenu({
  actions,
  disabled,
  children,
}: {
  actions: MessageMenuActions;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  if (disabled) return <>{children}</>;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className={MENU_CONTENT_CLASS}>
        <MenuBody
          actions={actions}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

/**
 * Three-dot "more" button that opens the same menu as right-click.
 */
export function MessageMoreDropdown({
  actions,
  className,
}: {
  actions: MessageMenuActions;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={t("More")}
          aria-label={t("More")}
          className={className}
        >
          <Icon icon="solar:menu-dots-bold" className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="center"
        className={MENU_CONTENT_CLASS}
      >
        <MenuBody
          actions={actions}
          Item={DropdownMenuItem}
          Separator={DropdownMenuSeparator}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
