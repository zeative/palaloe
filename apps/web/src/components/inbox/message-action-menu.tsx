"use client";

import { Icon } from "@iconify/react";
import { toast } from "sonner";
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
  onReply: () => void;
  onReact: (emoji: string) => void;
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
      toast.success("Message copied");
    } catch {
      toast.error("Couldn't copy the message");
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
          {(actions.canReply || !!actions.copyText) && (
            <Separator className="my-1" />
          )}
        </>
      )}
      {actions.canReply && (
        <Item onSelect={actions.onReply}>
          <Icon icon="lucide:reply" className="size-4" aria-hidden />
          Reply
        </Item>
      )}
      {!!actions.copyText && (
        <Item onSelect={handleCopy}>
          <Icon icon="lucide:copy" className="size-4" aria-hidden />
          Copy
        </Item>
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
          title="More"
          aria-label="More"
          className={className}
        >
          <Icon icon="lucide:ellipsis" className="size-4" />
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
