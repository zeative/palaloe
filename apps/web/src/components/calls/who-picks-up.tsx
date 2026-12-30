"use client";

import {
  type TCallMode,
  type TCrmChannel,
  isViaPhone,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { Segmented } from "@/components/ui/segmented";
import { inWords, t } from "@/i18n";
import { useSetTakes } from "@/services/channels";

export const PICKS_UP = inWords((): { value: TCallMode; label: string }[] => [
  { value: "OFF", label: t("Nobody") },
  { value: "TEAM", label: t("Your team") },
  { value: "AI", label: t("The AI") },
]);

/** Who answers when a customer calls this number. */
export function WhoPicksUp({ channel }: { channel: TCrmChannel }) {
  const set = useSetTakes();
  const mode = set.isPending
    ? (set.variables.calls ?? channel.calls)
    : channel.calls;
  return (
    <div className="border-input/70 flex flex-col gap-2 rounded-xl border px-3.5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <Icon
          icon="solar:phone-linear"
          className="text-muted-foreground size-4.5 shrink-0"
          aria-hidden
        />
        <span className="flex-1 font-medium">
          {t("Calls are picked up by")}
        </span>
        <Segmented
          label={t("Calls are picked up by")}
          value={mode}
          onChange={(calls) => set.mutate({ id: channel.id, calls })}
          options={PICKS_UP()}
        />
      </div>
      <p className="text-muted-foreground text-xs text-pretty">
        {mode === "OFF"
          ? isViaPhone(channel)
            ? t("Missed calls show up in the chat.")
            : t("Customers see no call button.")
          : mode === "TEAM"
            ? t("It rings here for everyone on the team.")
            : t(
                "The AI answers after a few seconds, from your knowledge base. Anyone here can take over.",
              )}
        {isViaPhone(channel) && mode !== "OFF"
          ? ` ${t("This is not WhatsApp's official way: try it with a number you can miss.")}`
          : null}
      </p>
    </div>
  );
}
