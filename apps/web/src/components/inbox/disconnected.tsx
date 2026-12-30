"use client";

import {
  type TCrmChannel,
  connectionBehind,
  isViaPhone,
} from "@palaloe/contracts";
import { EmptyState } from "@/components/empty-state";
import { Icon } from "@/components/icon";
import {
  useAddChannel,
  useMarketplaceConnect,
} from "@/components/onboarding/add-channel";
import { Button } from "@/components/ui/button";
import {
  PLATFORM_META,
  isMarketplacePlatform,
  logoOf,
} from "@/constants/platforms";
import { inWords, said, t } from "@/i18n";
import { useMay } from "@/stores/auth";
import { besideLogo } from "@/utils/account-tags";
import { cn } from "@/utils/classname";

const ASK = inWords(() => t("Ask whoever looks after the connections."));

/** What is wrong with an account that is off, and what puts it right. */
function useRepair(account: TCrmChannel) {
  const mayConnect = useMay()("connections", "edit");
  const setUp = useAddChannel((state) => state.setUp);
  const { connect, pendingPlatform } = useMarketplaceConnect();
  const platform = account.type as keyof typeof PLATFORM_META;
  const behind = connectionBehind(account);
  return {
    /** Why it stopped, where that is known. */
    problem:
      account.connected && account.token?.problem
        ? said(account.token.problem)
        : null,
    label: isViaPhone(account) ? t("Scan again") : t("Connect again"),
    isBusy: pendingPlatform === platform,
    /** Null for whoever may not. */
    putRight: mayConnect
      ? () => {
          if (isMarketplacePlatform(platform)) void connect(platform);
          else if (behind)
            setUp(behind.service, account.connected ? behind.id : undefined);
        }
      : null,
  };
}

/**
 * The account a chat came in on is off. Says so where the reply would be
 * written, with the way to put it right for whoever may.
 */
export function Disconnected({ account }: { account: TCrmChannel }) {
  const { problem, label, isBusy, putRight } = useRepair(account);
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <span className="min-w-0">
        <span className="text-foreground font-medium">
          {problem ?? t("{name} isn't connected.", { name: account.name })}
        </span>{" "}
        {putRight ? null : ASK()}
      </span>
      {putRight ? (
        <Button size="xs" isLoading={isBusy} onClick={putRight}>
          {label}
        </Button>
      ) : null}
    </span>
  );
}

/** The same beside its list, while no chat is open. */
export function AccountOff({
  account,
  className,
}: {
  account: TCrmChannel;
  className?: string;
}) {
  const { problem, label, isBusy, putRight } = useRepair(account);
  return (
    <EmptyState
      icon={<Icon icon={logoOf(account)} className="grayscale" aria-hidden />}
      title={t("{name} isn't connected", { name: besideLogo(account.name) })}
      description={problem ?? (putRight ? null : ASK())}
      secondary={
        putRight ? (
          <Button size="sm" isLoading={isBusy} onClick={putRight}>
            {label}
          </Button>
        ) : null
      }
      className={className}
    />
  );
}

/** And over the list, where there is nothing beside it: a phone, or the grid. */
export function AccountOffBar({
  account,
  className,
}: {
  account: TCrmChannel;
  className?: string;
}) {
  const { label, isBusy, putRight } = useRepair(account);
  return (
    <p
      role="status"
      className={cn(
        "border-input flex min-h-10 items-center gap-2 rounded-lg border border-dashed py-1 pr-1.5 pl-2.5 text-sm font-medium max-md:min-h-12 max-md:rounded-xl max-md:pr-2 max-md:pl-3",
        className,
      )}
    >
      <Icon
        icon="solar:plug-circle-linear"
        className="text-muted-foreground size-4.5 shrink-0"
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">{t("Not connected")}</span>
      {putRight ? (
        <Button size="xs" isLoading={isBusy} onClick={putRight}>
          {label}
        </Button>
      ) : null}
    </p>
  );
}
