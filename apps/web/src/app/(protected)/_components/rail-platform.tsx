"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import type { TNavArea } from "../_constants/nav";
import { AreaPages } from "./area-pages";
import type { TChannelEntry } from "./channel-entries";
import { RAIL_BUTTON, RAIL_HERE, SOFT_LOGO } from "./rail-look";
import { WaitingCount, WaitingDot, together, useWaiting } from "./waiting";

/** Long enough to pass over a logo on the way to another, in milliseconds. */
const OPENS_AFTER = 100;
/** Long enough to get from the logo to the list beside it. */
const CLOSES_AFTER = 200;

/**
 * A platform with several accounts: one logo, and the accounts in a list beside
 * it. A mouse only has to be over it, and a press goes to the one that was open
 * last; a finger or the keyboard opens the list.
 */
export function RailPlatform({
  area,
  entries,
}: {
  area: TNavArea;
  entries: TChannelEntry[];
}) {
  const waitingIn = useWaiting();
  const [open, setOpen] = useState(false);
  const logo = useRef<HTMLAnchorElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** A list that opened under the mouse leaves the focus where someone types. */
  const isUnderMouse = useRef(false);
  const pressedBy = useRef("");
  useEffect(() => () => clearTimeout(timer.current), []);

  const last = entries.find(({ isLast }) => isLast) ?? entries[0];
  const active = entries.some((entry) => entry.active);
  const isOff = entries.every((entry) => entry.isOff);

  const change = (next: boolean) => {
    clearTimeout(timer.current);
    setOpen(next);
  };
  const hover = (isOver: boolean) => (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => {
        if (isOver && !open) isUnderMouse.current = true;
        setOpen(isOver);
      },
      isOver ? OPENS_AFTER : CLOSES_AFTER,
    );
  };

  return (
    <Popover open={open} onOpenChange={change}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <span className="contents">
            <PopoverAnchor asChild>
              <Link
                ref={logo}
                prefetch={false}
                href={last.href}
                aria-label={t("{name}, {n} accounts", {
                  name: area.title,
                  n: entries.length,
                })}
                aria-current={active ? "true" : undefined}
                aria-haspopup="dialog"
                aria-expanded={open}
                onPointerEnter={hover(true)}
                onPointerLeave={hover(false)}
                onPointerDown={(event) => {
                  pressedBy.current = event.pointerType;
                  clearTimeout(timer.current);
                }}
                onClick={(event) => {
                  // `detail` is 0 when it was a key.
                  if (event.detail > 0 && pressedBy.current === "mouse")
                    return change(false);
                  event.preventDefault();
                  isUnderMouse.current = false;
                  change(!open);
                }}
                className={cn(
                  RAIL_BUTTON,
                  "group/rail",
                  open && "bg-sidebar-accent",
                  active && RAIL_HERE,
                )}
              >
                <Icon
                  icon={area.icon}
                  className={cn(
                    "size-5 transition-[opacity,filter]",
                    !active && !isOff && SOFT_LOGO,
                    isOff && "opacity-40 grayscale",
                  )}
                  aria-hidden
                />
                <span
                  aria-hidden
                  className="bg-background ring-border text-muted-foreground absolute right-0 bottom-0 grid h-3.5 min-w-3.5 place-items-center rounded-full px-[3px] text-[9px] leading-none font-semibold tabular-nums ring-1"
                >
                  {entries.length}
                </span>
                <WaitingDot
                  waiting={together(
                    entries.map(({ accountId }) => waitingIn(area, accountId)),
                  )}
                />
              </Link>
            </PopoverAnchor>
          </span>
        </ContextMenuTrigger>
        <ContextMenuContent className="max-h-(--radix-context-menu-content-available-height) w-52 overflow-y-auto">
          <AreaPages area={area} first={last.href} accountId={last.accountId} />
        </ContextMenuContent>
      </ContextMenu>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        collisionPadding={8}
        aria-label={area.title}
        onPointerEnter={hover(true)}
        onPointerLeave={hover(false)}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (isUnderMouse.current) return;
          const list = event.currentTarget as HTMLElement;
          list.querySelector("a")?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!isUnderMouse.current) logo.current?.focus();
        }}
        className="custom-scrollbar max-h-(--radix-popover-content-available-height) w-60 overflow-y-auto rounded-xl p-1"
      >
        <ul className="flex flex-col gap-px">
          {entries.map((entry) => (
            <li key={entry.key}>
              <Link
                prefetch={false}
                href={entry.href}
                title={[entry.address, entry.isOff && t("not connected")]
                  .filter(Boolean)
                  .join(" · ")}
                aria-current={entry.active ? "page" : undefined}
                onClick={() => change(false)}
                className={cn(
                  "hover:bg-accent focus-visible:bg-accent touch:min-h-11 flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm focus-visible:outline-none",
                  entry.active && "bg-accent font-medium",
                  entry.isOff && "text-subtle-foreground",
                )}
              >
                <Icon
                  icon={entry.logo}
                  className={cn(
                    "size-4.5 shrink-0",
                    entry.isOff && "opacity-40 grayscale",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                <WaitingCount waiting={waitingIn(area, entry.accountId)} />
                <span aria-hidden className="flex">
                  <AccountTag accountId={entry.accountId} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
