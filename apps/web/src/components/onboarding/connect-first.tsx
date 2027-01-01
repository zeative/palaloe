"use client";

import { Icon } from "@/components/icon";
import { EmptyState } from "@/components/empty-state";
import { useAddChannel } from "@/components/onboarding/add-channel";
import {
  CHANNEL_PLATFORM,
  CHANNEL_SERVICE,
  PLATFORM_META,
} from "@/constants/platforms";
import { t } from "@/i18n";
import { useChannels } from "@/services/channels";
import type { TChannel } from "@/stores/channel";

/**
 * Whether campaigns and templates can go out on this channel; undefined until that is
 * known. The sample shop's accounts do not count: nothing leaves them.
 */
export function useHasAccount(channel: TChannel): boolean | undefined {
  const { data } = useChannels();
  return data?.some(
    (account) =>
      account.connected && account.type === CHANNEL_PLATFORM[channel],
  );
}

/** For a page that can do nothing until the channel has an account. */
export function ConnectFirst({ channel }: { channel: TChannel }) {
  const { label, logo } = PLATFORM_META[CHANNEL_PLATFORM[channel]];
  const setUp = useAddChannel((s) => s.setUp);
  return (
    <EmptyState
      icon={<Icon icon={logo} aria-hidden />}
      title={t("Connect {name} first", { name: label })}
      action={{
        label: t("Set up {name}", { name: label }),
        onClick: () => setUp(CHANNEL_SERVICE[channel]),
      }}
    />
  );
}
