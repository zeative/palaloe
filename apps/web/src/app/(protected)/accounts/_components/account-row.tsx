"use client";

import { AccountTagEditor } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Status } from "@/components/status";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { PLATFORM_META, logoOf } from "@/constants/platforms";
import { t } from "@/i18n";
import { cn } from "@/utils/classname";
import {
  handleOf,
  isMarketplaceAccount,
  type Account,
  type Health,
} from "./account-shared";

/** What a marketplace shop can be told to do. */
type ShopActions = {
  /** Connecting it is the owner's. */
  owner: false | { onReconnect: () => void; onDisconnect: () => void };
  /** Pulls recent chats now. */
  onSync: () => void;
  syncing: boolean;
};

/**
 * What a row of this page is laid out by, accounts and services alike: what it is,
 * how it is doing, and what can be done, each on a line of its own down the page.
 */
export const ROW =
  "grid grid-cols-[3.25rem_minmax(0,1fr)_1rem_5.25rem] items-center gap-x-3.5 border-b py-3.5 last:border-b-0 sm:grid-cols-[3.25rem_minmax(0,1fr)_8rem_5.5rem] sm:gap-x-4";
export const ROW_NAME =
  "font-display truncate text-[1.0625rem] leading-6 font-bold tracking-[-0.02em]";

/** One account: which it is, and whether messages get through. */
export function AccountRow({
  account,
  health,
  note,
  shop,
  onKeys,
}: {
  account: Account;
  health: Health;
  /** After its number or handle. */
  note?: string;
  shop?: ShopActions;
  /** Opens the keys behind it, and how to connect it. */
  onKeys: () => void;
}) {
  const last = isMarketplaceAccount(account)
    ? account.marketplace?.lastSyncedAt
    : account.lastUpdated;
  const platform = PLATFORM_META[account.type];
  const owner = shop?.owner;
  const isActive = account.marketplace?.status === "ACTIVE";
  const handle = handleOf(account);
  // One that was never given a name: its number, and the logo says the rest.
  const isNamed = !handle || !account.name.includes(handle);
  const name = isNamed ? account.name : handle;
  const about = [isNamed && handle, note].filter(Boolean);
  return (
    <li className={cn("group/row", ROW)}>
      <span className="border-input/70 grid size-13 shrink-0 place-items-center rounded-2xl border">
        <Icon
          icon={logoOf(account)}
          className="size-6"
          aria-label={platform.label}
        />
      </span>
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className={ROW_NAME}>{name}</h2>
          <AccountTagEditor accountId={account.id} />
        </div>
        <p className="text-muted-foreground truncate text-sm tabular-nums">
          {about.length > 0 ? about.join(" · ") : platform.label}
        </p>
      </div>
      <div className="flex flex-col" title={health.detail}>
        <Status shape={health.shape} tone={health.tone}>
          <span className="max-sm:sr-only">{health.label}</span>
        </Status>
        {health.rank === 3 && last ? (
          <span className="text-subtle-foreground pl-5.5 text-xs max-sm:hidden">
            <Time value={last} />
          </span>
        ) : null}
      </div>
      {shop ? (
        <div className="flex items-center justify-end gap-1">
          {owner && health.rank < 3 ? (
            <Button variant="outline" size="xs" onClick={owner.onReconnect}>
              {t("Reconnect")}
            </Button>
          ) : null}
          {owner || isActive ? (
            <RowMenu label={t("Actions for {name}", { name: account.name })}>
              {isActive ? (
                <DropdownMenuItem
                  onSelect={shop.onSync}
                  disabled={shop.syncing}
                >
                  <Icon
                    icon="solar:refresh-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Get new chats now")}
                </DropdownMenuItem>
              ) : null}
              {owner ? (
                <>
                  <DropdownMenuItem onSelect={owner.onReconnect}>
                    <Icon
                      icon="solar:link-minimalistic-2-linear"
                      className="size-4"
                      aria-hidden
                    />
                    {t("Reconnect")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onKeys}>
                    <Icon
                      icon="solar:key-minimalistic-linear"
                      className="size-4"
                      aria-hidden
                    />
                    {t("Its app's keys")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={owner.onDisconnect}
                  >
                    <Icon
                      icon="solar:unlink-minimalistic-linear"
                      className="size-4"
                      aria-hidden
                    />
                    {t("Disconnect")}
                  </DropdownMenuItem>
                </>
              ) : null}
            </RowMenu>
          ) : null}
        </div>
      ) : (
        <Button variant="outline" size="xs" className="w-full" onClick={onKeys}>
          {health.rank === 3
            ? t("Manage")
            : account.connected
              ? t("Fix")
              : t("Connect")}
        </Button>
      )}
    </li>
  );
}
