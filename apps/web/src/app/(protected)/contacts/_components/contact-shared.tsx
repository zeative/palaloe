"use client";

import { Icon } from "@iconify/react";
import type { ContactLabel } from "@/components/contact-label-badge";
import { contactCategoryLabel } from "@/constants/contact-categories";
import { cn } from "@/utils/classname";
import type { ContactRow } from "../_types/contact";

export type ContactChannel = "WHATSAPP" | "INSTAGRAM";
export type ContactCategoryFilter = "all" | ContactChannel;

export const CONTACT_LABELS: { value: ContactLabel; label: string }[] = [
  { value: "NEW_LEAD", label: "New lead" },
  { value: "IN_CONTACT", label: "In contact" },
  { value: "CALL_BOOKED", label: "Call booked" },
  { value: "CALL_FINISHED", label: "Call finished" },
  { value: "CALL_CANCELED", label: "Call canceled" },
  { value: "WON", label: "Won" },
  { value: "LOST", label: "Lost" },
];

export const nf = new Intl.NumberFormat("en-US");

export function formatWib(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function channelTitle(channel?: ContactChannel) {
  return channel === "WHATSAPP"
    ? "WhatsApp"
    : channel === "INSTAGRAM"
      ? "Instagram"
      : null;
}

const LOGO: Record<string, string> = {
  WHATSAPP: "logos:whatsapp-icon",
  INSTAGRAM: "brand:instagram",
};

/** Real brand logo for known channels; anything else falls back to a globe plus its verbatim label. */
export function ChannelLogo({
  category,
  className,
}: {
  category?: string | null;
  className?: string;
}) {
  const logo = category ? LOGO[category] : undefined;
  const label = contactCategoryLabel(category, "Unknown channel");
  if (!logo) {
    return (
      <Icon
        icon="lucide:globe"
        className={cn("text-muted-foreground size-4", className)}
        role="img"
        aria-label={label}
      />
    );
  }
  return (
    <Icon
      icon={logo}
      className={cn("size-4", className)}
      role="img"
      aria-label={label}
    />
  );
}

export function initialOf(name?: string | null) {
  const trimmed = name?.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : "?";
}

export function ContactAvatar({
  contact,
}: {
  contact: Pick<ContactRow, "name" | "category">;
}) {
  return (
    <span className="relative inline-flex size-9 shrink-0">
      <span
        className="bg-muted text-muted-foreground flex size-9 items-center justify-center rounded-full text-sm font-semibold"
        aria-hidden
      >
        {initialOf(contact.name)}
      </span>
      <span className="bg-card ring-card absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full ring-2">
        <ChannelLogo category={contact.category} className="size-3.5" />
      </span>
    </span>
  );
}

function hoursLeftLabel(expiresAt: string) {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return null;
  const minutes = Math.round(ms / 60000);
  return minutes < 60
    ? `${minutes}m left`
    : `${Math.floor(minutes / 60)}h left`;
}

/** 24h customer-service window, derived by the API from the last inbound message. */
export function ReachableStatus({
  contact,
}: {
  contact: Pick<ContactRow, "inWindow" | "windowExpiresAt">;
}) {
  const { inWindow, windowExpiresAt } = contact;
  const expiry = formatWib(windowExpiresAt);

  if (inWindow) {
    const left = windowExpiresAt ? hoursLeftLabel(windowExpiresAt) : null;
    return (
      <span
        className="inline-flex flex-col gap-0.5 whitespace-nowrap"
        title={expiry ? `Window closes ${expiry} WIB` : undefined}
      >
        <span className="text-success inline-flex items-center gap-1.5 text-xs font-medium">
          <Icon
            icon="lucide:message-circle-check"
            className="size-3.5"
            aria-hidden
          />
          Open
        </span>
        {left ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {left}
          </span>
        ) : null}
      </span>
    );
  }

  if (!windowExpiresAt) {
    return (
      <span
        className="text-muted-foreground inline-flex items-center gap-1.5 text-xs whitespace-nowrap"
        title="This contact hasn't messaged you yet"
      >
        <Icon
          icon="lucide:message-circle-dashed"
          className="size-3.5"
          aria-hidden
        />
        No messages yet
      </span>
    );
  }

  return (
    <span
      className="text-muted-foreground inline-flex items-center gap-1.5 text-xs whitespace-nowrap"
      title={expiry ? `Closed ${expiry} WIB` : undefined}
    >
      <Icon icon="lucide:message-circle-x" className="size-3.5" aria-hidden />
      Closed
    </span>
  );
}
