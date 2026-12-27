"use client";

import {
  type TCallMode,
  type TCrmChannel,
  isViaPhone,
} from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { Segmented } from "@/components/ui/segmented";
import { useSetTakes } from "@/services/channels";

const MODES: { value: TCallMode; label: string }[] = [
  { value: "OFF", label: "Nobody" },
  { value: "TEAM", label: "Your team" },
  { value: "AI", label: "The AI" },
];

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
        <span className="flex-1 font-medium">Calls are picked up by</span>
        <Segmented
          label="Calls are picked up by"
          value={mode}
          onChange={(calls) => set.mutate({ id: channel.id, calls })}
          options={MODES}
        />
      </div>
      <p className="text-muted-foreground text-xs text-pretty">
        {mode === "OFF"
          ? isViaPhone(channel)
            ? "The phone rings as always. Missed calls show up in the chat."
            : "Customers see no call button."
          : mode === "TEAM"
            ? "It rings here for everyone on the team."
            : "The AI answers after a few seconds, from your knowledge base. Anyone here can take over."}
        {isViaPhone(channel) && mode !== "OFF"
          ? " This is not WhatsApp's official way: try it with a number you can miss."
          : null}
      </p>
    </div>
  );
}
