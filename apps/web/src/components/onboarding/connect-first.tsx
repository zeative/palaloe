"use client";

import { isViaPhone } from "@palaloe/contracts";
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
 * Whether campaigns and templates can go out on this channel, which takes an
 * account through Meta; undefined until that is known. The sample shop's do not
 * count: nothing leaves them.
 */
export function useHasAccount(channel: TChannel): boolean | undefined {
  const { data } = useChannels();
  return data?.some(
    (account) =>
      account.connected &&
      account.type === CHANNEL_PLATFORM[channel] &&
      !isViaPhone(account),
  );
}

/** For a page that can do nothing until the channel has an account. */
export function ConnectFirst({ channel }: { channel: TChannel }) {
  const { label, logo } = PLATFORM_META[CHANNEL_PLATFORM[channel]];
  const open = useAddChannel((s) => s.open);
  // A linked number is there: say why it is not enough.
  const { data } = useChannels();
  const isLinked = data?.some(
    (account) =>
      account.type === CHANNEL_PLATFORM[channel] && isViaPhone(account),
  );
  return (
    <EmptyState
      icon={<Icon icon={logo} aria-hidden />}
      title={
        isLinked
          ? t("This needs a {name} number through Meta", { name: label })
          : t("Connect {name} first", { name: label })
      }
      action={{
        label: t("Set up {name}", { name: label }),
        onClick: () => open({ service: CHANNEL_SERVICE[channel], way: true }),
      }}
    />
  );
}
