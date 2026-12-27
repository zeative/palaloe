"use client";

import {
  ACCOUNT_COLOURS,
  ACCOUNT_LABEL_MAX,
  type TAccountColour,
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
import { useAccountTag } from "@/services/channels";
import { type TApiError, request } from "@/utils/api";
import { cn } from "@/utils/classname";

/** Bright, with ink on them in both themes: at 10px a pale one says nothing. */
const FILL: Record<TAccountColour, string> = {
  pink: "bg-[#ff85d0]",
  blue: "bg-[#8fbaff]",
  lime: "bg-[#b9e35c]",
  orange: "bg-[#ffab61]",
  violet: "bg-[#c1a6ff]",
  teal: "bg-[#62d8d5]",
  coral: "bg-[#ff9a8d]",
  stone: "bg-[#cfcfc8]",
};

const PILL =
  "text-2xs inline-flex h-4 min-w-5 shrink-0 items-center justify-center rounded-[5px] px-1 leading-none font-bold tracking-[0.01em] text-[#1a1a19] uppercase";

/**
 * Which of several accounts on one platform: next to its logo wherever chats of
 * more than one come together. Nothing where there is only one.
 */
export function AccountTag({
  accountId,
  className,
}: {
  accountId: string | undefined;
  className?: string;
}) {
  const tag = useAccountTag(accountId);
  if (!tag) return null;
  return (
    <span className={cn(PILL, FILL[tag.colour], className)} title={tag.name}>
      <span aria-hidden>{tag.text}</span>
      <span className="sr-only">{tag.name}, </span>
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
  const keep = (colour: TAccountColour) =>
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
          "focus-visible:ring-ring/50 transition-[box-shadow] hover:shadow-[0_0_0_2px_var(--background),0_0_0_3px_var(--input)] focus-visible:ring-2 focus-visible:outline-none",
        )}
        aria-label={`Label of ${tag.name}: ${tag.text}. Change it`}
      >
        {tag.text}
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-60 flex-col gap-3 p-3">
        <Input
          value={text}
          maxLength={ACCOUNT_LABEL_MAX}
          onChange={(event) => setDraft(event.target.value.toUpperCase())}
          onKeyDown={(event) => event.key === "Enter" && keep(tag.colour)}
          aria-label="Label"
          className="h-8 font-semibold uppercase"
          spellCheck={false}
        />
        <div
          role="radiogroup"
          aria-label="Colour"
          className="flex justify-between"
        >
          {ACCOUNT_COLOURS.map((colour) => (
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
