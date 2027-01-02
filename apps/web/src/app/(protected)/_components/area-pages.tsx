"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import {
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import { t } from "@/i18n";
import { useMay } from "@/stores/auth";
import { isOpen, type TNavArea } from "../_constants/nav";

/** Right-click an icon on the rail: straight to one of its pages. */
export function AreaPages({
  area,
  first,
  accountId,
}: {
  area: TNavArea;
  /** Where the icon itself leads. */
  first: string;
  accountId?: string;
}) {
  const may = useMay();
  const pages = area.items;
  return (
    <>
      <ContextMenuItem asChild>
        <a href={first} target="_blank" rel="noreferrer">
          <Icon icon="solar:arrow-right-up-linear" aria-hidden />
          {t("Open in a new tab")}
        </a>
      </ContextMenuItem>
      {pages.length > 1 ? <ContextMenuSeparator /> : null}
      {pages.length > 1
        ? pages
            .filter((item) => isOpen(item, may))
            .map((item) => (
              <ContextMenuItem key={item.url} asChild>
                <Link
                  prefetch={false}
                  href={
                    accountId && item === area.items[0]
                      ? `${item.url}?account=${accountId}`
                      : item.url
                  }
                >
                  <Icon icon={item.icon} aria-hidden />
                  {item.title}
                </Link>
              </ContextMenuItem>
            ))
        : null}
    </>
  );
}
