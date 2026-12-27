"use client";

import { Icon } from "@/components/icon";
import { PLATFORM_META, type TPlatform, logoOf } from "@/constants/platforms";
import { cn } from "@/utils/classname";
import { ContactAvatar } from "./contact-avatar";

/** The customer, and in the corner the channel they write from. */
export function ChatAvatar({
  name,
  src,
  isGroup,
  from,
  size = 36,
  ring = "ring-sidebar",
  className,
}: {
  name: string;
  src?: string | null;
  isGroup?: boolean;
  /** Left out where every chat is from the same one. */
  from?: { type: TPlatform; externalChannelId?: string };
  size?: number;
  /** The colour the row lies on, which cuts the corner out. */
  ring?: string;
  className?: string;
}) {
  return (
    <span className="relative shrink-0">
      <ContactAvatar
        name={name}
        src={src}
        isGroup={isGroup}
        size={size}
        className={className}
      />
      {from ? (
        <span
          className={cn(
            "bg-background absolute -right-1 -bottom-0.5 grid size-4 place-items-center rounded-full ring-2 max-md:size-5",
            ring,
          )}
        >
          <Icon
            icon={logoOf(from)}
            className="size-3 max-md:size-3.5"
            aria-label={PLATFORM_META[from.type].label}
          />
        </span>
      ) : null}
    </span>
  );
}
