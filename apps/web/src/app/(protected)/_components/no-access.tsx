"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { EmptyState } from "@/components/empty-state";
import { Icon } from "@/components/icon";
import { Page } from "@/components/page";
import { t } from "@/i18n";
import { useMay } from "@/stores/auth";
import { INBOX_AREA, firstPage } from "../_constants/nav";

/** In place of a page this person's role does not open. */
export function NoAccess() {
  const router = useRouter();
  const pathname = usePathname();
  const first = firstPage(useMay());
  // Everyone lands on the inbox after signing in, whatever they work on.
  const isStart = pathname === INBOX_AREA().items[0].url;
  useEffect(() => {
    if (isStart) router.replace(first);
  }, [isStart, first, router]);
  if (isStart) return null;
  return (
    <Page>
      <EmptyState
        icon={
          <Icon icon="solar:lock-keyhole-minimalistic-linear" aria-hidden />
        }
        title={t("Your role does not open this")}
        action={{ label: t("Go back"), href: first }}
      />
    </Page>
  );
}
