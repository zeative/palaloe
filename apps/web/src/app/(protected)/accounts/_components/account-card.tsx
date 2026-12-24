"use client";

import { useRef } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/classname";
import {
  HealthBadge,
  PLATFORM,
  formatDateTime,
  handleOf,
  isMarketplaceAccount,
  relativeTime,
  type Account,
  type Health,
} from "./account-shared";

type AccountCardProps = {
  account: Account;
  health: Health;
  now: number;
  /** Marketplace shops only: WhatsApp and Instagram are set up on the server. */
  shop?: {
    onReconnect: () => void;
    onDisconnect: (account: Account, returnFocus: HTMLElement | null) => void;
    /** Pulls recent chats now. */
    onSync: (account: Account) => void;
    syncing: boolean;
  };
};

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export function AccountCard({ account, health, now, shop }: AccountCardProps) {
  const disconnectRef = useRef<HTMLButtonElement>(null);
  const platform = PLATFORM[account.type] ?? PLATFORM.WHATSAPP;
  const isWhatsApp = account.type === "WHATSAPP";
  const isMarketplace = isMarketplaceAccount(account);
  const handle = handleOf(account);
  const synced =
    (isMarketplace ? account.marketplace?.lastSyncedAt : account.lastUpdated) ??
    null;
  const viaLogo = isWhatsApp ? "logos:meta-icon" : platform.logo;

  return (
    <article
      className={cn(
        "bg-card flex min-w-0 flex-col rounded-xl border shadow-sm",
        health.tone === "failed" && "border-destructive/30",
        health.tone === "attention" && "border-warning/30",
      )}
      aria-label={`${account.name}, ${platform.label}, ${health.label}`}
    >
      <header className="flex items-start gap-3 border-b px-5 py-4">
        <span className="bg-background grid size-10 shrink-0 place-items-center rounded-lg border">
          <Icon
            icon={platform.logo}
            className="size-5"
            aria-label={platform.label}
          />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="truncate text-sm font-semibold tracking-tight">
            {account.name}
          </h3>
          <p className="text-muted-foreground truncate text-xs tabular-nums">
            {handle ??
              `No ${isWhatsApp ? "number" : isMarketplace ? "shop ID" : "username"} recorded`}
          </p>
        </div>
        <HealthBadge health={health} />
      </header>

      <dl className="grid flex-1 grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Fact label="Connection">
            <span
              className={cn(
                "text-sm",
                health.tone === "failed" && "text-destructive",
                health.tone === "attention" && "text-warning",
              )}
            >
              {health.detail}
            </span>
          </Fact>
        </div>
        <Fact label="Connected via">
          <span className="inline-flex items-center gap-1.5">
            <Icon icon={viaLogo} className="size-3.5 shrink-0" aria-hidden />
            {platform.via}
          </span>
        </Fact>
        <Fact label={isMarketplace ? "Last chat synced" : "Last message"}>
          {synced ? (
            <time
              dateTime={synced}
              title={`${formatDateTime(synced)} WIB`}
              className="tabular-nums"
            >
              {relativeTime(synced, now)}
            </time>
          ) : (
            <span className="text-muted-foreground">Nothing yet</span>
          )}
        </Fact>
      </dl>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {shop ? (
            <Button variant="outline" size="sm" onClick={shop.onReconnect}>
              <Icon icon="lucide:link" className="size-4" aria-hidden />
              Reconnect
            </Button>
          ) : null}
          {shop && account.marketplace?.status === "ACTIVE" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => shop.onSync(account)}
              disabled={shop.syncing}
            >
              <Icon
                icon={shop.syncing ? "lucide:loader-2" : "lucide:refresh-cw"}
                className={cn("size-4", shop.syncing && "animate-spin")}
                aria-hidden
              />
              {shop.syncing ? "Syncing…" : "Sync chats"}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" asChild>
            <Link href="/ai-configuration">
              <Icon
                icon="lucide:sliders-horizontal"
                className="size-4"
                aria-hidden
              />
              AI settings
            </Link>
          </Button>
        </div>
        {shop ? (
          <Button
            ref={disconnectRef}
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => shop.onDisconnect(account, disconnectRef.current)}
          >
            Disconnect
          </Button>
        ) : null}
      </footer>
    </article>
  );
}

export function AccountCardSkeleton() {
  return (
    <div className="bg-card flex flex-col rounded-xl border shadow-sm">
      <div className="flex items-start gap-3 border-b px-5 py-4">
        <Skeleton className="size-10 rounded-lg" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-5 w-20" />
      </div>
      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-32" />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t px-5 py-3">
        <div className="flex gap-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-8 w-28" />
        </div>
        <Skeleton className="size-9" />
      </div>
    </div>
  );
}
