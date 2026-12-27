"use client";

// Registers the icons before anything renders one.
import "@/components/brand/brand-icons";
import { Icon as Iconify } from "@iconify/react";

/**
 * An icon by its name, e.g. "solar:inbox-linear", from the ones in the app
 * (`bun design/icons.mjs` adds a new one). It is in the page as it arrives,
 * so nothing pops in; only the logos wait for the browser, since iconify names
 * their gradients anew on each side.
 */
export function Icon(props: React.ComponentProps<typeof Iconify>) {
  const isLogo = /^(brand|logos):/.test(String(props.icon));
  return <Iconify ssr={!isLogo} {...props} />;
}
