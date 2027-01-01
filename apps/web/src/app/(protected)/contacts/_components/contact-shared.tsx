"use client";

import { Icon } from "@/components/icon";
import { contactCategoryLabel } from "@/constants/contact-categories";
import { PLATFORM_META, type TPlatform } from "@/constants/platforms";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";

export type ContactChannel =
  "WHATSAPP" | "INSTAGRAM" | "FACEBOOK" | "THREADS" | "DISCORD" | "EMAIL";
export type ContactCategoryFilter = "all" | ContactChannel;

/** The channel's own logo; one this build does not know gets a globe and its name. */
export function ChannelLogo({
  category,
  className,
}: {
  category?: string | null;
  className?: string;
}) {
  const known = PLATFORM_META[category as TPlatform];
  return (
    <Icon
      icon={known?.logo ?? "solar:global-linear"}
      className={cn("size-3.5", !known && "text-muted-foreground", className)}
      role="img"
      aria-label={contactCategoryLabel(category, t("Unknown channel"))}
    />
  );
}
