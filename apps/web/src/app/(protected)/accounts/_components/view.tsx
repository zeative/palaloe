"use client";

import { connectionBehind, isViaPhone } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/error-state";
import {
  AddChannelButton,
  useAddChannel,
  useMarketplaceConnect,
} from "@/components/onboarding/add-channel";
import { Notice, Page, RefreshFailed } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CHANNEL_SERVICE,
  MARKETPLACE_PLATFORMS,
  PLATFORM_META,
  isMarketplacePlatform,
  shopName,
  type TPlatform,
} from "@/constants/platforms";
import { t, tn } from "@/i18n";
import { inboxKeys } from "@/services/inbox/cache";
import { useNow } from "@/hooks/use-now";
import { useMay } from "@/stores/auth";
import {
  type MarketplacePlatform,
  useGetChannels,
  useGetMarketplaceStatus,
  useSyncMarketplaceShop,
} from "../_api";
import { DisconnectDialog } from "./account-dialogs";
import { AccountRow } from "./account-row";
import { Extras } from "./extras";
import {
  ACCOUNTS_PARAMS,
  errorText,
  healthOf,
  type Account,
  type AccountsResponse,
} from "./account-shared";

const PLATFORMS: TPlatform[] = [
  "WHATSAPP",
  "INSTAGRAM",
  "FACEBOOK",
  "THREADS",
  "TIKTOK",
  "SHOPEE",
  "TIKTOK_SHOP",
  "DISCORD",
  "EMAIL",
];

type OauthResult = { platform: MarketplacePlatform; label: string } & (
  { ok: true } | { ok: false; reason: string }
);

/** Set by the marketplace callback page (accounts/connect/[platform]). */
function readOauthResult(params: URLSearchParams): OauthResult | null {
  const platform = MARKETPLACE_PLATFORMS.find(
    (m) => m === params.get("marketplace"),
  );
  const result = params.get("marketplace_result");
  if (!platform || !result) return null;
  const { label } = PLATFORM_META[platform];
  return result === "success"
    ? { platform, label: shopName(label), ok: true }
    : {
        platform,
        label: shopName(label),
        ok: false,
        reason:
          params.get("reason") || t("{name} didn't say why.", { name: label }),
      };
}

export default function AccountsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const now = useNow();

  const [oauthResult, setOauthResult] = useState<OauthResult | null>(() =>
    readOauthResult(searchParams),
  );
  const [disconnecting, setDisconnecting] = useState<Account | null>(null);

  // The marketplace callback redirects here with its result: show it once, then clean the URL.
  useEffect(() => {
    const result = searchParams.get("marketplace_result");
    if (!result) return;
    if (result === "success")
      queryClient.invalidateQueries({ queryKey: ["channels"] });
    router.replace("/accounts");
  }, [searchParams, router, queryClient]);

  const { data, isLoading, isError, isFetching, refetch } =
    useGetChannels(ACCOUNTS_PARAMS);
  const { data: marketplaceStatus } = useGetMarketplaceStatus();
  const { connect: connectMarketplace } = useMarketplaceConnect();
  const setUp = useAddChannel((state) => state.setUp);
  const mayConnect = useMay()("connections", "edit");
  const accounts: Account[] = useMemo(
    () =>
      ((data as AccountsResponse | undefined)?.content?.entries ?? []).filter(
        // The sample shop's are no accounts of yours.
        (account) => !account.sample,
      ),
    [data],
  );

  const {
    mutateAsync: sync,
    isPending: syncing,
    variables: syncingId,
  } = useSyncMarketplaceShop();
  const runSync = async (account: Account) => {
    try {
      const { messages } = await sync(account.id);
      await queryClient.invalidateQueries({ queryKey: ["channels"] });
      await queryClient.invalidateQueries({ queryKey: inboxKeys.all });
      toast.success(
        messages > 0
          ? tn(
              messages,
              "{n} new message from {name}",
              "{n} new messages from {name}",
              { name: account.name },
            )
          : t("{name} is up to date", { name: account.name }),
      );
    } catch (err) {
      toast.error(
        t("Couldn't reach {name}. {reason}", {
          name: account.name,
          reason: errorText(err),
        }),
      );
    }
  };

  return (
    <Page
      busy={isFetching && !isLoading}
      actions={accounts.length > 0 ? <AddChannelButton /> : null}
    >
      {oauthResult ? (
        <Notice
          tone={oauthResult.ok ? "neutral" : "danger"}
          icon={oauthResult.ok ? "solar:check-linear" : undefined}
          role={oauthResult.ok ? "status" : "alert"}
          action={
            <div className="flex items-center gap-1">
              {oauthResult.ok ? null : (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setOauthResult(null);
                    void connectMarketplace(oauthResult.platform);
                  }}
                >
                  {t("Try again")}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t("Dismiss")}
                onClick={() => setOauthResult(null)}
              >
                <Icon icon="solar:close-linear" aria-hidden />
              </Button>
            </div>
          }
        >
          {oauthResult.ok
            ? t("{name} connected", { name: oauthResult.label })
            : t("{name} wasn't connected. {reason}", {
                name: oauthResult.label,
                reason: oauthResult.reason,
              })}
        </Notice>
      ) : null}
      {isError && data ? (
        <RefreshFailed
          what={t("your accounts")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}
      {isError && !data ? (
        <ErrorState
          title={t("Couldn't load your accounts")}
          onRetry={() => void refetch()}
        />
      ) : !isLoading && accounts.length === 0 ? (
        <div className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-6">
          <div className="texture-dots border-input flex flex-wrap items-center gap-4 rounded-2xl border border-dashed px-5 py-6">
            <h2 className="font-display min-w-0 flex-1 text-[1.0625rem] font-bold tracking-[-0.02em]">
              {t("No channels yet")}
            </h2>
            <AddChannelButton />
          </div>
        </div>
      ) : (
        <ul
          className="mx-auto w-full max-w-[47rem] px-(--gutter) pt-3"
          aria-busy={isFetching}
        >
          {isLoading
            ? [0, 1, 2].map((i) => (
                <li key={i} className="flex items-center gap-4 py-4">
                  <Skeleton className="size-13 rounded-2xl" />
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3.5 w-24" />
                  </div>
                </li>
              ))
            : PLATFORMS.map((platform) => {
                const own = accounts
                  .filter((account) => account.type === platform)
                  .map((account) => ({
                    account,
                    health: healthOf(account, now),
                  }))
                  .sort(
                    (a, b) =>
                      a.health.rank - b.health.rank ||
                      a.account.name.localeCompare(b.account.name),
                  );
                const market = isMarketplacePlatform(platform)
                  ? platform
                  : null;
                return own.map(({ account, health }) => (
                  <AccountRow
                    key={account.id}
                    account={account}
                    health={health}
                    note={
                      isViaPhone(account)
                        ? t("Linked by QR code")
                        : market &&
                            marketplaceStatus?.[market].replies === false
                          ? t("Replies go through Seller Centre")
                          : undefined
                    }
                    shop={
                      market
                        ? {
                            owner: mayConnect && {
                              onReconnect: () =>
                                void connectMarketplace(market),
                              onDisconnect: () => setDisconnecting(account),
                            },
                            onSync: () => void runSync(account),
                            syncing: syncing && syncingId === account.id,
                          }
                        : undefined
                    }
                    onKeys={() => {
                      const behind = connectionBehind(account);
                      if (!behind)
                        setUp(CHANNEL_SERVICE[PLATFORM_META[platform].channel]);
                      else
                        setUp(
                          behind.service,
                          account.connected ? behind.id : undefined,
                        );
                    }}
                  />
                ));
              })}
        </ul>
      )}
      <Extras />

      <DisconnectDialog
        account={disconnecting}
        onClose={() => setDisconnecting(null)}
      />
    </Page>
  );
}
