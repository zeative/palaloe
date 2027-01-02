"use client";

import type { TCrmChannel } from "@palaloe/contracts";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CallCenter } from "@/components/calls/call-center";
import { AddChannel } from "@/components/onboarding/add-channel";
import { SampleShopStrip } from "@/components/onboarding/sample-shop";
import { Find } from "@/components/find";
import { ProofDialog } from "@/components/proof-dialog";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { useChannels } from "@/services/channels";
import { useNoteAddress } from "@/services/domain";
import { useLiveInbox } from "@/services/inbox/live";
import { VIEW_ONLY } from "@palaloe/contracts";
import { CanEditProvider, useMay } from "@/stores/auth";
import { findNav, hasPanel, isFullBleedRoute, isOpen } from "../_constants/nav";
import { AppSidebar } from "./app-sidebar";
import { NoAccess } from "./no-access";
import { TabBar } from "./tab-bar";

/**
 * The rail and the area's pages lie on one ground, and the page is a sheet on
 * it. In an inbox the conversation list takes the panel's place; an area with
 * one page has none. What is on the sheet is the page's own, from its bar down
 * (components/page). On a phone the page is the screen, over a tab bar.
 */
export function AppShell({
  accounts,
  children,
}: {
  /** What the server knew when it drew the page, so the rail is there at once. */
  accounts?: TCrmChannel[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  useChannels({ initial: accounts });
  useLiveInbox();
  useNoteAddress();
  const [panelOpen, setPanelOpen] = useState(true);
  const withPanel = hasPanel(pathname);
  const may = useMay();
  const here = findNav(pathname)?.item;
  const canOpen = !here || isOpen(here, may);
  const canEdit =
    !here?.feature ||
    VIEW_ONLY.includes(here.feature) ||
    may(here.feature, "edit");
  const page = canOpen ? (
    <CanEditProvider value={canEdit}>{children}</CanEditProvider>
  ) : (
    <NoAccess />
  );

  return (
    <SidebarProvider
      open={withPanel && panelOpen}
      onOpenChange={(open) => {
        if (withPanel) setPanelOpen(open);
      }}
      className="bg-sidebar"
      style={
        {
          "--sidebar-width": "18rem",
          "--sidebar-width-icon": "3.5rem",
        } as React.CSSProperties
      }
    >
      <AppSidebar />
      <AddChannel />
      <ProofDialog />
      <Find />
      {may("calls", "edit") ? <CallCenter /> : null}
      {isFullBleedRoute(pathname) && canOpen ? (
        // An inbox brings its own sheet, for the chat; the strip stays above it.
        // Its lists scroll, the window never does.
        <SidebarInset className="h-(--view-height) bg-transparent max-md:fixed max-md:inset-x-0 max-md:top-(--view-top) md:h-svh md:overflow-clip">
          <SampleShopStrip className="md:shadow-panel md:mt-2 md:mr-2 md:rounded-xl md:border-b-0" />
          <div className="relative min-h-0 flex-1">{page}</div>
        </SidebarInset>
      ) : (
        <SidebarInset className="bg-transparent max-md:pb-(--tab-bar) md:h-svh md:py-2 md:pr-2">
          <Sheet pathname={pathname}>{page}</Sheet>
        </SidebarInset>
      )}
      <TabBar />
    </SidebarProvider>
  );
}

/** On a phone the window scrolls as ever; from a tablet up the sheet does. */
function Sheet({
  pathname,
  children,
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  // Going back finds the place you left, which the browser only does for the
  // window.
  const ref = useRef<HTMLDivElement>(null);
  const places = useRef(new Map<string, number>());
  const wentBackTo = useRef<string | null>(null);
  useEffect(() => {
    const onBack = () => {
      wentBackTo.current = window.location.pathname;
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);
  useLayoutEffect(() => {
    const place = places.current.get(pathname) ?? 0;
    ref.current?.scrollTo(0, wentBackTo.current === pathname ? place : 0);
    wentBackTo.current = null;
  }, [pathname]);

  return (
    <div className="bg-background md:shadow-panel flex min-h-0 flex-1 flex-col md:overflow-hidden md:rounded-xl">
      <SampleShopStrip />
      <div
        ref={ref}
        onScroll={(event) =>
          places.current.set(pathname, event.currentTarget.scrollTop)
        }
        // `relative`: a switch in a form hides an input of its own, which would
        // otherwise be placed from the window and make that scroll as well.
        className="relative flex min-h-0 flex-1 flex-col md:overflow-y-auto"
      >
        {children}
      </div>
    </div>
  );
}
