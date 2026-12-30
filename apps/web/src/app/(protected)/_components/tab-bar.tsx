"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icon";
import { inWords, t } from "@/i18n";
import { useUpdates } from "@/services/updates";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import {
  TAB_AREAS,
  isFullBleedRoute,
  openAreas,
  tabOf,
  type TNavArea,
} from "../_constants/nav";
import { WaitingCount, useWaiting } from "./waiting";

const MENU = inWords(() => ({
  id: "menu",
  title: t("Menu"),
  icon: "solar:hamburger-menu-linear",
  iconOn: "solar:hamburger-menu-linear",
}));

/**
 * A phone's navigation, under the thumb: the pages used all day, and the menu
 * for the rest. Out of the way in a chat and while something is typed.
 */
export function TabBar() {
  const pathname = usePathname();
  const inChat = useSearchParams().has("chat") && isFullBleedRoute(pathname);
  const waitingIn = useWaiting();
  const may = useMay();
  const { data: updates } = useUpdates();
  const current = tabOf(pathname)?.id ?? MENU().id;
  if (inChat) return null;

  return (
    <nav
      aria-label={t("Main")}
      className="bg-background/92 fixed inset-x-0 bottom-0 z-40 grid h-(--tab-bar) auto-cols-fr grid-flow-col border-t pb-(--safe-bottom) backdrop-blur-lg md:hidden pointer-coarse:in-[:root:has(:is(input,textarea):focus)]:hidden"
    >
      {[
        ...openAreas(TAB_AREAS(), may).map((area) => ({
          ...area,
          href: area.items[0].url,
        })),
        { ...MENU(), href: "/menu" },
      ].map((tab) => {
        const active = tab.id === current;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "focus-visible:ring-ring/50 flex flex-col items-center justify-center gap-0.5 text-[0.6875rem] leading-4 font-medium transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset active:opacity-60",
              active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <span className="relative">
              <Icon
                icon={active ? tab.iconOn : tab.icon}
                className="size-6"
                aria-hidden
              />
              {tab.id !== MENU().id ? (
                <WaitingCount
                  waiting={waitingIn(tab as TNavArea)}
                  className="ring-background absolute -top-1 -right-2 ring-2"
                />
              ) : tab.id === MENU().id && updates?.isNew ? (
                // A new version is out: which one is in the menu.
                <span
                  aria-hidden
                  className="bg-brand ring-background absolute -top-0.5 -right-1 size-2 rounded-full ring-2"
                />
              ) : null}
            </span>
            {tab.title}
          </Link>
        );
      })}
    </nav>
  );
}
