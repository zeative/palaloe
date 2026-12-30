"use client";

import { AccountTag } from "@/components/account-tag";
import { PICKS_UP } from "@/components/calls/who-picks-up";
import { Icon } from "@/components/icon";
import { Section } from "@/components/page";
import { Segmented } from "@/components/ui/segmented";
import { logoOf } from "@/constants/platforms";
import { t } from "@/i18n";
import { isOffered, useChannels, useSetTakes } from "@/services/channels";
import { useMay } from "@/stores/auth";

/** Who answers when a customer calls, number by number. */
export function PicksUp() {
  const { data } = useChannels();
  const set = useSetTakes();
  const canEdit = useMay()("connections", "edit");
  const numbers = (data ?? []).filter(
    (channel) =>
      channel.type === "WHATSAPP" && isOffered(channel, channel.calls === "AI"),
  );
  if (numbers.length === 0) return null;
  return (
    <Section id="picks-up" title={t("Picks up")}>
      <ul>
        {numbers.map((channel) => (
          <li
            key={channel.id}
            className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b py-2 first:pt-0 last:border-b-0 last:pb-0"
          >
            <Icon
              icon={logoOf(channel)}
              className="size-[1.125rem] shrink-0"
              aria-hidden
            />
            <AccountTag accountId={channel.id} />
            <span className="min-w-0 flex-1 truncate text-sm">
              {channel.name}
            </span>
            <Segmented
              label={t("Who picks up on {name}", { name: channel.name })}
              options={PICKS_UP()}
              value={
                set.isPending && set.variables.id === channel.id
                  ? (set.variables.calls ?? channel.calls)
                  : channel.calls
              }
              disabled={!canEdit}
              onChange={(calls) => set.mutate({ id: channel.id, calls })}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}
