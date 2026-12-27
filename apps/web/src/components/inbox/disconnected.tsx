"use client";

import {
  type TCrmChannel,
  connectionBehind,
  isViaPhone,
} from "@palaloe/contracts";
import {
  useAddChannel,
  useMarketplaceConnect,
} from "@/components/onboarding/add-channel";
import { Button } from "@/components/ui/button";
import { PLATFORM_META, isMarketplacePlatform } from "@/constants/platforms";
import { useMay } from "@/stores/auth";

/**
 * The account a chat came in on is off. Says so where the reply would be
 * written, with the way to put it right for whoever may.
 */
export function Disconnected({ account }: { account: TCrmChannel }) {
  const mayConnect = useMay()("connections", "edit");
  const setUp = useAddChannel((state) => state.setUp);
  const { connect, pendingPlatform } = useMarketplaceConnect();
  const platform = account.type as keyof typeof PLATFORM_META;
  const behind = connectionBehind(account);
  const why = account.connected
    ? account.token?.problem
    : `${account.name} isn't connected.`;

  const putRight = () => {
    if (isMarketplacePlatform(platform)) void connect(platform);
    else if (behind)
      setUp(behind.service, account.connected ? behind.id : undefined);
  };
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <span className="min-w-0">
        <span className="text-foreground font-medium">{why}</span>{" "}
        {mayConnect ? null : "Ask whoever looks after the connections."}
      </span>
      {mayConnect ? (
        <Button
          size="xs"
          isLoading={pendingPlatform === platform}
          onClick={putRight}
        >
          {isViaPhone(account) ? "Scan again" : "Connect again"}
        </Button>
      ) : null}
    </span>
  );
}
