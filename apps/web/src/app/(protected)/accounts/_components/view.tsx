"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@iconify/react";
import { useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type MarketplacePlatform,
  useGetChannels,
  useGetMarketplaceStatus,
} from "../_api";
import { AccountCard, AccountCardSkeleton } from "./account-card";
import { DisconnectDialog, type DialogTarget } from "./account-dialogs";
import {
  ACCOUNTS_PARAMS,
  PLATFORM,
  healthOf,
  useNow,
  type Account,
  type AccountsResponse,
  type HealthTone,
  type Platform,
} from "./account-shared";
import {
  MarketplaceSection,
  useMarketplaceConnect,
} from "./marketplace-section";
import { REPOSITORY } from "@/constants/brand";
import { shopName } from "@/constants/platforms";

const PLATFORMS = ["WHATSAPP", "INSTAGRAM"] as const;
const MARKETPLACES: MarketplacePlatform[] = ["SHOPEE", "TIKTOK_SHOP"];
const TONE_ORDER: Record<HealthTone, number> = {
  failed: 0,
  attention: 1,
  neutral: 2,
  ok: 3,
};

type OauthResult = { platform: MarketplacePlatform; label: string } & (
  { ok: true } | { ok: false; reason: string }
);

/** Set by the marketplace callback page (accounts/connect/[platform]). */
function readOauthResult(params: URLSearchParams): OauthResult | null {
  const platform = MARKETPLACES.find((m) => m === params.get("marketplace"));
  const result = params.get("marketplace_result");
  if (!platform || !result) return null;
  const { label } = PLATFORM[platform];
  return result === "success"
    ? { platform, label: shopName(label), ok: true }
    : {
        platform,
        label: shopName(label),
        ok: false,
        reason: params.get("reason") || `${label} didn't say why.`,
      };
}

function OauthBanner({
  result,
  onDismiss,
  onRetry,
}: {
  result: OauthResult;
  onDismiss: () => void;
  onRetry: () => void;
}) {
  return (
    <div
      className={
        result.ok
          ? "border-success/30 bg-success/6 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm"
          : "border-destructive/30 bg-destructive/5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm"
      }
      role={result.ok ? "status" : "alert"}
    >
      <Icon
        icon={result.ok ? "lucide:check-circle-2" : "lucide:alert-circle"}
        className={
          result.ok
            ? "text-success mt-0.5 size-4 shrink-0"
            : "text-destructive mt-0.5 size-4 shrink-0"
        }
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">
          {result.ok
            ? `${result.label} connected`
            : `${result.label} wasn't connected`}
        </span>
        <span className="text-muted-foreground wrap-break-word">
          {result.ok ? (
            <>
              It&apos;s listed below. Choose how the AI replies on it in{" "}
              <Link
                href="/ai-configuration"
                className="text-foreground font-medium underline underline-offset-4"
              >
                AI configuration
              </Link>
              .
            </>
          ) : (
            result.reason
          )}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {!result.ok ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          <Icon icon="lucide:x" className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

/** What to set on the server for each of Meta's channels. */
const META_SETUP: Record<"WHATSAPP" | "INSTAGRAM", string[]> = {
  WHATSAPP: [
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_ACCESS_TOKEN",
    "META_APP_SECRET",
    "META_WEBHOOK_VERIFY_TOKEN",
  ],
  INSTAGRAM: [
    "INSTAGRAM_ACCOUNT_ID",
    "INSTAGRAM_ACCESS_TOKEN",
    "META_APP_SECRET",
    "META_WEBHOOK_VERIFY_TOKEN",
  ],
};

/** WhatsApp and Instagram are connected by whoever runs the server. */
function MetaSetup({ platform }: { platform: "WHATSAPP" | "INSTAGRAM" }) {
  return (
    <div className="bg-card flex items-start gap-3 rounded-xl border border-dashed px-5 py-4">
      <Icon
        icon="lucide:key-round"
        className="text-muted-foreground mt-0.5 size-4 shrink-0"
        aria-hidden
      />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-semibold">
          No {PLATFORM[platform].label} {PLATFORM[platform].noun} connected
        </span>
        <span className="text-muted-foreground text-xs">
          Set{" "}
          {META_SETUP[platform].map((name, i) => (
            <span key={name}>
              {i > 0 ? ", " : null}
              <code className="font-mono">{name}</code>
            </span>
          ))}{" "}
          on the API server and restart it. The steps are in{" "}
          <a
            href={`${REPOSITORY}/blob/main/docs/channels.md`}
            target="_blank"
            rel="noreferrer"
            className="text-foreground font-medium underline underline-offset-4"
          >
            Connecting channels
          </a>
          .
        </span>
      </div>
    </div>
  );
}

function GroupHeading({
  platform,
  count,
}: {
  platform: Platform;
  count?: number;
}) {
  const p = PLATFORM[platform];
  return (
    <div className="flex items-center gap-2">
      <Icon icon={p.logo} className="size-4" aria-hidden />
      <h2 className="text-base font-semibold tracking-tight">{p.label}</h2>
      {count !== undefined ? (
        <span className="text-muted-foreground text-sm tabular-nums">
          · {count} {count === 1 ? p.noun : `${p.noun}s`}
        </span>
      ) : null}
    </div>
  );
}

function AccountsSkeleton() {
  return (
    <div
      className="flex flex-col gap-8"
      aria-busy="true"
      aria-label="Loading accounts"
    >
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col gap-3">
          <Skeleton className="h-5 w-40" />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <AccountCardSkeleton />
            <AccountCardSkeleton />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AccountsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const now = useNow();

  const [oauthResult, setOauthResult] = useState<OauthResult | null>(() =>
    readOauthResult(searchParams),
  );
  const [disconnectTarget, setDisconnectTarget] = useState<DialogTarget | null>(
    null,
  );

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
  const { connect: connectMarketplace, pendingPlatform } =
    useMarketplaceConnect();
  const accounts: Account[] = useMemo(
    () => (data as AccountsResponse | undefined)?.content?.entries ?? [],
    [data],
  );

  const marketplaceGroups = useMemo(
    () =>
      MARKETPLACES.map((platform) => ({
        platform,
        items: accounts
          .filter((a) => a.type === platform)
          .map((account) => ({ account, health: healthOf(account, now) }))
          .sort(
            (a, b) =>
              TONE_ORDER[a.health.tone] - TONE_ORDER[b.health.tone] ||
              a.account.name.localeCompare(b.account.name),
          ),
      })),
    [accounts, now],
  );

  const groups = useMemo(
    () =>
      PLATFORMS.map((platform) => ({
        platform,
        items: accounts
          .filter((a) => a.type === platform)
          .map((account) => ({ account, health: healthOf(account, now) }))
          .sort(
            (a, b) =>
              TONE_ORDER[a.health.tone] - TONE_ORDER[b.health.tone] ||
              a.account.name.localeCompare(b.account.name),
          ),
      })),
    [accounts, now],
  );

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title="Accounts"
        description="The WhatsApp numbers, Instagram accounts and marketplace shops your chats come from."
        actions={
          <>
            {isFetching && !isLoading ? (
              <span
                className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
                role="status"
              >
                <Icon
                  icon="lucide:loader-2"
                  className="size-3.5 animate-spin"
                  aria-hidden
                />
                Updating…
              </span>
            ) : null}
          </>
        }
        className="pb-0"
      />

      {oauthResult ? (
        <OauthBanner
          result={oauthResult}
          onDismiss={() => setOauthResult(null)}
          onRetry={() => {
            setOauthResult(null);
            void connectMarketplace(oauthResult.platform);
          }}
        />
      ) : null}

      {isError && data ? (
        <div
          className="border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          role="alert"
        >
          <span className="inline-flex items-center gap-2">
            <Icon
              icon="lucide:alert-circle"
              className="text-destructive size-4 shrink-0"
              aria-hidden
            />
            Couldn&apos;t refresh accounts. Showing the last loaded list.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : null}

      {isLoading ? (
        <AccountsSkeleton />
      ) : isError && !data ? (
        <div className="bg-card rounded-xl border shadow-sm">
          <ErrorState
            title="Couldn't load accounts"
            description="The list of connected accounts didn't load. Nothing was changed."
            onRetry={() => refetch()}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-8" aria-busy={isFetching}>
          {groups.map(({ platform, items }) => (
            <section
              key={platform}
              className="flex flex-col gap-3"
              aria-label={PLATFORM[platform].label}
            >
              <GroupHeading platform={platform} count={items.length} />
              {items.length === 0 ? (
                <MetaSetup platform={platform} />
              ) : (
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                  {items.map(({ account, health }) => (
                    <AccountCard
                      key={account.id}
                      account={account}
                      health={health}
                      now={now}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {isLoading || (isError && !data) ? null : (
        <div className="flex flex-col gap-8" aria-busy={isFetching}>
          {marketplaceGroups.map(({ platform, items }) => (
            <MarketplaceSection
              key={platform}
              platform={platform}
              status={marketplaceStatus}
              items={items}
              now={now}
              onDisconnect={(a, returnFocus) =>
                setDisconnectTarget({ account: a, returnFocus })
              }
              connect={connectMarketplace}
              connecting={pendingPlatform === platform}
            />
          ))}
        </div>
      )}

      <DisconnectDialog
        target={disconnectTarget}
        onClose={() => setDisconnectTarget(null)}
      />
    </section>
  );
}
