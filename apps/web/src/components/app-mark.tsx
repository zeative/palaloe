"use client";

import { AppIcon } from "@/components/brand";
import { pictureUrl } from "@/constants/brand";
import { useSite } from "@/stores/site";
import { cn } from "@/utils/classname";

/** The install's logo, or Palaloe's while it has none of its own. */
export function AppMark({
  size = 32,
  className,
  on,
}: {
  size?: number;
  className?: string;
  /** For a ground that stays light or dark, whatever the theme is. */
  on?: "light" | "dark";
}) {
  const { logo, logoDark } = useSite().shown;
  const mark = (src: string | null, where?: string) =>
    src ? (
      // As tall as ours; a wide one may be wider, up to what a rail has.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        height={size}
        className={cn("shrink-0 object-contain", className, where)}
        style={{ height: size, maxWidth: size * 4 }}
      />
    ) : (
      <AppIcon size={size} className={cn(className, where)} />
    );
  const light = logo && pictureUrl("logo", logo);
  const dark = logoDark ? pictureUrl("logoDark", logoDark) : light;
  if (on || light === dark) return mark(on === "dark" ? dark : light);
  return (
    <>
      {mark(light, "dark:hidden")}
      {mark(dark, "hidden dark:block")}
    </>
  );
}
