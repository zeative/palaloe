"use client";

import { AppIcon } from "@/components/brand";
import { logoUrl } from "@/constants/brand";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";

/** The install's logo, or Palaloe's while it has none of its own. */
export function AppMark({
  size = 32,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const { shown } = useSite();
  if (!shown.logo) return <AppIcon size={size} className={className} />;
  return (
    // As tall as ours; a wide one may be wider, up to what a rail has.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={shown.logo.startsWith("data:") ? shown.logo : logoUrl(shown.logo)}
      alt=""
      height={size}
      className={cn("shrink-0 object-contain", className)}
      style={{ height: size, maxWidth: size * 4 }}
    />
  );
}
