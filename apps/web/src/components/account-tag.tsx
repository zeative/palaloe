"use client";

import {
  COLOURS,
  ACCOUNT_LABEL_MAX,
  type TColour,
  type TCrmChannelTagRequest,
  apiUrl,
} from "@palaloe/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { t } from "@/i18n";
import { useAccountTag } from "@/services/channels";
import { type TApiError, request } from "@/utils/api";
import { cn } from "@/utils/classname";
import { FILL } from "@/utils/colours";

const PILL =
  "text-2xs inline-flex h-4 min-w-5 shrink-0 items-center justify-center rounded-[5px] px-1 leading-none font-bold tracking-[0.01em] text-[#1a1a19] uppercase";

/** On a logo it is small, and in the corner: to be read, and not in the way. */
const SIZE = {
  normal: "",
  mini: "h-[13px] min-w-4 rounded-[4px] px-[3px] text-[9px] leading-none",
  micro:
    "h-[11px] min-w-[14px] rounded-[3px] px-[2.5px] text-[8px] leading-none tracking-normal",
};

/**
 * Nothing goes in or out of it now, so its colour is only just there. It is not
 * see-through: the logo it lies on would show.
 */
const OFF =
  "bg-[image:linear-gradient(color-mix(in_srgb,var(--background)_86%,transparent)_0_0)] text-[color-mix(in_srgb,var(--subtle-foreground)_72%,var(--background))]";

/**
 * Which of several accounts on one platform: next to its logo wherever chats of
 * more than one come together. Nothing where there is only one.
 */
export function AccountTag({
  accountId,
  size = "normal",
  className,
}: {
  accountId: string | undefined;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const tag = useAccountTag(accountId);
  if (!tag) return null;
  return (
    <span
      className={cn(
        PILL,
        SIZE[size],
        FILL[tag.colour],
        tag.isOff && OFF,
        className,
      )}
      title={
        tag.isOff ? t("{name}, not connected", { name: tag.name }) : tag.name
      }
    >
      <span aria-hidden>{tag.text}</span>
      <span className="sr-only">
        {tag.isOff ? t("{name}, not connected", { name: tag.name }) : tag.name}
        ,{" "}
      </span>
    </span>
  );
}

/** The same, to press: a few letters and a colour of your own. */
export function AccountTagEditor({ accountId }: { accountId: string }) {
  const tag = useAccountTag(accountId);
  const client = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (data: TCrmChannelTagRequest) =>
      request<null>("put", apiUrl.crm.channelTag(accountId), data),
    onSuccess: () => client.invalidateQueries({ queryKey: ["channels"] }),
    onError: (error) => toast.error((error as unknown as TApiError).message),
  });
  if (!tag) return null;
  const text = draft ?? tag.text;
  const keep = (colour: TColour) =>
    save.mutate({ label: text.trim() || null, colour });

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) setDraft(null);
        else if (draft !== null && draft.trim() !== tag.text) keep(tag.colour);
      }}
    >
      <PopoverTrigger
        className={cn(
          PILL,
          FILL[tag.colour],
          tag.isOff && OFF,
          "focus-visible:ring-ring/50 transition-[box-shadow] hover:shadow-[0_0_0_2px_var(--background),0_0_0_3px_var(--input)] focus-visible:ring-2 focus-visible:outline-none",
        )}
        aria-label={t("Label of {name}: {text}. Change it", {
          name: tag.name,
          text: tag.text,
        })}
      >
        {tag.text}
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-60 flex-col gap-3 p-3">
        <Input
          value={text}
          maxLength={ACCOUNT_LABEL_MAX}
          onChange={(event) => setDraft(event.target.value.toUpperCase())}
          onKeyDown={(event) => event.key === "Enter" && keep(tag.colour)}
          aria-label={t("Label")}
          className="h-8 font-semibold uppercase"
          spellCheck={false}
        />
        <div
          role="radiogroup"
          aria-label={t("Colour")}
          className="flex justify-between"
        >
          {COLOURS.map((colour) => (
            <button
              key={colour}
              type="button"
              role="radio"
              aria-checked={colour === tag.colour}
              aria-label={colour}
              onClick={() => keep(colour)}
              className={cn(
                FILL[colour],
                "focus-visible:ring-ring/50 grid size-5.5 place-items-center rounded-full text-[#1a1a19] transition-[scale] hover:scale-110 focus-visible:ring-2 focus-visible:outline-none",
              )}
            >
              {colour === tag.colour ? (
                <Icon
                  icon="solar:check-linear"
                  className="size-3"
                  aria-hidden
                />
              ) : null}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
