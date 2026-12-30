"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { isFullBleedRoute } from "@/app/(protected)/_constants/nav";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { useOnboarding, useSampleShop } from "@/services/onboarding";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";

/** Fills the inbox with the made-up shop and goes there. */
export function OpenSampleShop(
  props: Pick<React.ComponentProps<typeof Button>, "variant" | "size">,
) {
  const router = useRouter();
  const { load } = useSampleShop();
  return (
    <Button
      variant="outline"
      size="sm"
      {...props}
      isLoading={load.isPending}
      onClick={() =>
        load.mutate(undefined, { onSuccess: () => router.push("/inbox") })
      }
    >
      {t("Open the sample")}
    </Button>
  );
}

/** Above every page while the sample shop is open, so nobody mistakes it. */
export function SampleShopStrip({ className }: { className?: string }) {
  const { data } = useOnboarding();
  const mayChange = useMay()("connections", "edit");
  const { remove } = useSampleShop();
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  if (!data?.sample.loaded) return null;

  return (
    <aside
      aria-label={t("Sample shop")}
      className={cn(
        "bg-background flex shrink-0 items-center gap-x-2 border-b px-(--gutter) py-1 text-xs max-md:h-10 max-md:pr-1.5",
        className,
      )}
    >
      <Icon
        icon="solar:flask-bold-duotone"
        className="text-brand-text size-4 shrink-0"
        aria-hidden
      />
      <p className="min-w-0 flex-1">
        <span className="font-medium">{t("Sample shop")}</span>
        <span className="text-muted-foreground max-md:hidden">
          . {t("Nothing you send leaves.")}
        </span>
      </p>
      <div
        className={cn(
          "flex shrink-0 items-center gap-1",
          !mayChange && "hidden",
        )}
      >
        {data.steps.channel ? null : (
          <Button asChild variant="ghost" size="xs" className="hover:bg-input">
            <Link href="/get-started">{t("Connect your own")}</Link>
          </Button>
        )}
        <Button
          variant="ghost"
          size="xs"
          className="hover:bg-input"
          onClick={() => setAsking(true)}
        >
          {t("Remove")}
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("Remove the sample shop?")}
        description={t("What you added yourself stays.")}
        confirmLabel={t("Remove")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync();
          setAsking(false);
          // The chat that was open went with it.
          if (isFullBleedRoute(pathname)) router.replace(pathname);
        }}
      />
    </aside>
  );
}
