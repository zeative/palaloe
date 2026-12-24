"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { useLiveInbox } from "@/services/inbox/live";
import { findNav, isFullBleedRoute } from "../_constants/nav";
import AppBar from "./app-bar";
import { AppSidebar } from "./app-sidebar";
import { LayoutContent } from "./layout-content";

/**
 * The rail, then the area's pages in a panel beside it. In an inbox the
 * conversation list takes the panel's place; an area with one page has none.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useLiveInbox();
  const [panelOpen, setPanelOpen] = useState(true);
  const area = findNav(pathname)?.area;
  const hasPanel =
    !!area && area.items.length > 1 && !isFullBleedRoute(pathname);

  return (
    <SidebarProvider
      open={hasPanel && panelOpen}
      onOpenChange={(open) => {
        if (hasPanel) setPanelOpen(open);
      }}
      style={
        {
          "--sidebar-width": "16.25rem",
          "--sidebar-width-icon": "3.25rem",
        } as React.CSSProperties
      }
    >
      <AppSidebar />
      <SidebarInset>
        <AppBar hasPanel={hasPanel} />
        <LayoutContent>{children}</LayoutContent>
      </SidebarInset>
    </SidebarProvider>
  );
}
