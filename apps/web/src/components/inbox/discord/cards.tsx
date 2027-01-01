"use client";

import type { TCard, TCardButton, TDiscordMention } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { cn } from "@/utils/classname";
import { ChatLink } from "../chat-link";
import { DiscordText } from "./text";

/** What a program laid out: a card with a line in its own colour, and buttons under it. */
export function DiscordCards({
  cards,
  buttons,
  mentions,
  isTheirs,
}: {
  cards: TCard[];
  buttons: TCardButton[];
  mentions?: TDiscordMention[];
  isTheirs: boolean;
}) {
  const text = (value: string) => (
    <DiscordText text={value} mentions={mentions} isTheirs={isTheirs} />
  );
  return (
    <div className="flex max-w-full flex-col gap-1.5">
      {cards.map((card, i) => (
        <div
          key={i}
          className="bg-background/70 dark:bg-background/40 relative flex w-[26rem] max-w-full flex-col gap-1.5 overflow-hidden rounded-lg py-2.5 pr-3 pl-4"
        >
          <span
            aria-hidden
            className="bg-foreground/20 absolute inset-y-0 left-0 w-1"
            style={card.colour ? { background: card.colour } : undefined}
          />
          {card.author ? (
            <p className="text-xs font-semibold">{card.author}</p>
          ) : null}
          {card.title ? (
            <p className="font-semibold break-words">
              {card.url ? (
                <ChatLink url={card.url} isTheirs={isTheirs}>
                  {card.title}
                </ChatLink>
              ) : (
                card.title
              )}
            </p>
          ) : null}
          {card.text ? (
            <div className="break-words whitespace-pre-wrap">
              {text(card.text)}
            </div>
          ) : null}
          {card.fields.length > 0 ? (
            <dl className="mt-0.5 grid grid-cols-3 gap-x-4 gap-y-2">
              {card.fields.map((field, at) => (
                <div
                  key={at}
                  className={cn("min-w-0", !field.isShort && "col-span-full")}
                >
                  <dt className="text-xs font-semibold break-words">
                    {field.name}
                  </dt>
                  <dd className="text-muted-foreground break-words whitespace-pre-wrap">
                    {text(field.text)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {card.footer ? (
            <p className="text-subtle-foreground text-2xs">{card.footer}</p>
          ) : null}
        </div>
      ))}
      {buttons.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {buttons.map(({ label, url }, i) => {
            const look =
              "bg-background/70 dark:bg-background/40 inline-flex h-7 max-w-full items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium";
            return url ? (
              <span key={i} className={cn(look, "[&_a]:no-underline")}>
                <ChatLink url={url} isTheirs={isTheirs}>
                  {label}
                </ChatLink>
                <Icon
                  icon="solar:arrow-right-up-linear"
                  className="text-subtle-foreground size-3"
                  aria-hidden
                />
              </span>
            ) : (
              // Only someone on Discord can press it.
              <span key={i} className={cn(look, "text-muted-foreground")}>
                {label}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
