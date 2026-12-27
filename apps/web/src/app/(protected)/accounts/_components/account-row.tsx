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
  return (
    <li className="group/row flex items-center gap-4 py-4">
      <span className="border-input/70 grid size-13 shrink-0 place-items-center rounded-2xl border">
        <Icon
          icon={logoOf(account)}
          className="size-6"
          aria-label={platform.label}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <AccountTagEditor accountId={account.id} />
          <h2 className="font-display truncate text-[1.0625rem] leading-6 font-bold tracking-[-0.02em]">
            {account.name}
          </h2>
        </div>
        <p className="text-muted-foreground truncate text-sm tabular-nums">
          {[platform.label, handleOf(account), note]
            .filter((part) => part && part !== account.name)
            .join(" · ")}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end" title={health.detail}>
        <Status shape={health.shape} tone={health.tone}>
          <span className="max-sm:sr-only">{health.label}</span>
        </Status>
        {health.rank === 3 && last ? (
          <span className="text-subtle-foreground text-xs max-sm:hidden">
            <Time value={last} />
          </span>
        ) : null}
      </div>
      {shop ? (
        <div className="flex shrink-0 items-center gap-1">
          {owner && health.rank < 3 ? (
            <Button variant="outline" size="xs" onClick={owner.onReconnect}>
              Reconnect
            </Button>
          ) : null}
          {owner || isActive ? (
            <RowMenu label={`Actions for ${account.name}`}>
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
                  Get new chats now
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
                    Reconnect
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onKeys}>
                    <Icon
                      icon="solar:key-minimalistic-linear"
                      className="size-4"
                      aria-hidden
                    />
                    Its app&apos;s keys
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
                    Disconnect
                  </DropdownMenuItem>
                </>
              ) : null}
            </RowMenu>
          ) : null}
        </div>
      ) : (
        <Button variant="outline" size="xs" onClick={onKeys}>
          {health.rank === 3 ? "Manage" : account.connected ? "Fix" : "Connect"}
        </Button>
      )}
    </li>
  );
}
