"use client";

import { usePathname } from "next/navigation";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { APP_NAME } from "@/constants/brand";
import { cn } from "@/utils/classname";
import { findNav, isFullBleedRoute } from "../_constants/nav";

export default function AppBar({ hasPanel }: { hasPanel: boolean }) {
  const pathname = usePathname();

  if (isFullBleedRoute(pathname)) return null;

  const title = findNav(pathname)?.item.title ?? APP_NAME;

  return (
    <header className="bg-background/90 sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2.5 border-b px-4 backdrop-blur-md md:px-5">
      {/* On a desktop there is only something to toggle while a panel is there. */}
      <SidebarTrigger
        className={cn(
          "text-muted-foreground -ml-1.5 shrink-0",
          !hasPanel && "md:hidden",
        )}
      />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
    </header>
  );
}
