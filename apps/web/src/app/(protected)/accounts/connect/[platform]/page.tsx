"use client";

import { useEffect, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { type MarketplacePlatform, useConnectMarketplace } from "../../_api";
import { errorText } from "../../_components/account-shared";
import { Page } from "@/components/page";
import { Spinner } from "@/components/ui/spinner";
import { PLATFORM_META, shopName } from "@/constants/platforms";
import { t } from "@/i18n";

const PLATFORM_BY_SLUG: Record<string, MarketplacePlatform> = {
  shopee: "SHOPEE",
  tiktok: "TIKTOK",
  "tiktok-shop": "TIKTOK_SHOP",
};

/**
 * Where Shopee and TikTok Shop send the seller back after they approve the app.
 * The marketplace puts the authorization code on the URL; this page hands it, with the
 * state the API issued, to the API under the admin's own session, then returns to the
 * Accounts page with the result. Nothing is exchanged in the browser.
 */
export default function MarketplaceConnectCallback() {
  const router = useRouter();
  const params = useParams<{ platform: string }>();
  const search = useSearchParams();
  const { mutateAsync: connect } = useConnectMarketplace();
  const started = useRef(false);
  const platform = PLATFORM_BY_SLUG[params.platform];

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const finish = (result: "success" | "error", reason?: string) => {
      const query = new URLSearchParams({
        marketplace: platform ?? "",
        marketplace_result: result,
      });
      if (reason) query.set("reason", reason);
      router.replace(`/accounts?${query.toString()}`);
    };

    if (!platform)
      return finish("error", t("Unknown marketplace in the sign-in link."));
    const code = search.get("code");
    const state = search.get("state");
    const shopId = search.get("shop_id") ?? undefined;
    if (!code)
      return finish(
        "error",
        t("{name} didn't return an approval. Access may have been declined.", {
          name: PLATFORM_META[platform].label,
        }),
      );
    if (!state)
      return finish(
        "error",
        t("The sign-in link was incomplete. Start again from Connect shop."),
      );

    connect({ platform, code, state, ...(shopId ? { shopId } : {}) })
      .then(() => finish("success"))
      .catch((err) => finish("error", errorText(err)));
  }, [platform, search, connect, router]);

  const label = platform ? PLATFORM_META[platform].label : t("the marketplace");
  return (
    <Page>
      <div
        className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3 text-sm"
        role="status"
      >
        <Spinner />
        {t("Connecting your {name}…", { name: shopName(label) })}
      </div>
    </Page>
  );
}
