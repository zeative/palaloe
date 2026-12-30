"use client";

import { formatWhatsappNumber } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import {
  AddChannelButton,
  useAddChannel,
} from "@/components/onboarding/add-channel";
import { OpenSampleShop } from "@/components/onboarding/sample-shop";
import { Button } from "@/components/ui/button";
import {
  CHANNEL_SERVICE,
  PLATFORM_META,
  type TPlatform,
} from "@/constants/platforms";
import { t, tx } from "@/i18n";
import { useChannels } from "@/services/channels";
import { useOnboarding } from "@/services/onboarding";
import { ownAddress } from "@/utils/own-address";

/**
 * An inbox without a single chat: nothing is connected yet, or nobody has
 * written yet. The two look the same in a list and need different things.
 */
export function InboxWelcome({
  platform,
  className,
}: {
  platform?: TPlatform;
  className?: string;
}) {
  const { data: channels } = useChannels();
  const { data: onboarding } = useOnboarding();
  const setUp = useAddChannel((s) => s.setUp);
  if (!channels) return null;
  const accounts = channels.filter(
    ({ type, connected }) => connected && (!platform || type === platform),
  );
  const sample = onboarding?.sample.available ? <OpenSampleShop /> : null;

  if (accounts.length === 0 && platform) {
    const { label, logo, channel } = PLATFORM_META[platform];
    return (
      <EmptyState
        icon={<Icon icon={logo} aria-hidden />}
        title={t("{name} isn't connected", { name: label })}
        action={{
          label: t("Set up {name}", { name: label }),
          onClick: () => setUp(CHANNEL_SERVICE[channel]),
        }}
        className={className}
      />
    );
  }

  if (accounts.length === 0) {
    return (
      <EmptyState
        icon={<Icon icon="solar:plug-circle-bold-duotone" aria-hidden />}
        title={t("Add your first channel")}
        secondary={
          <>
            <AddChannelButton />
            {sample}
          </>
        }
        className={className}
      />
    );
  }

  const [account] = accounts;
  const address = accounts.length === 1 ? ownAddress(account) : null;
  return (
    <EmptyState
      icon={<Icon icon="solar:dialog-bold-duotone" aria-hidden />}
      title={t("Ready for the first message")}
      description={
        accounts.length === 1 ? (
          <>
            {tx("{name} is connected.", {
              name: (
                <span className="text-foreground font-medium">
                  {account.type === "WHATSAPP" && account.phone
                    ? formatWhatsappNumber(account.phone)
                    : account.name}
                </span>
              ),
            })}
          </>
        ) : (
          t("Your accounts are connected.")
        )
      }
      secondary={
        <>
          {address ? (
            <Button asChild size="sm">
              <a href={address} target="_blank" rel="noreferrer">
                {t("Write to yourself")}
              </a>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="ghost">
            <Link href="/get-started">{t("Nothing arrives?")}</Link>
          </Button>
        </>
      }
      className={className}
    />
  );
}
