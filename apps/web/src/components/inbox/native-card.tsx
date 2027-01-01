"use client";

import {
  type TDiscordMention,
  type TShownNative,
  formatWhatsappNumber,
  normalizeWhatsappNumber,
} from "@palaloe/contracts";
import { CallCard, MayCallCard } from "@/components/calls/call-card";
import { CopyButton } from "@/components/copy";
import { Icon } from "@/components/icon";
import { t, tn } from "@/i18n";
import { cn } from "@/utils/classname";
import { ContactAvatar } from "./contact-avatar";
import { DiscordCards } from "./discord/cards";

const money = (price: { amount: number; currency: string }) => {
  const maximumFractionDigits = price.amount % 1 ? 2 : 0;
  try {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: price.currency,
      maximumFractionDigits,
    }).format(price.amount);
  } catch {
    // The customer's app says what the currency is, and may say anything.
    return `${price.currency} ${price.amount.toLocaleString("id-ID", { maximumFractionDigits })}`;
  }
};

const PANEL = "bg-background/70 dark:bg-background/40 rounded-xl";

/** A contact, a place, a poll or an order, each in a shape of its own. */
export function NativeCard({
  native,
  customer = "",
  mentions,
  isTheirs = false,
}: {
  native: TShownNative;
  customer?: string;
  /** Whom the text on it tags. */
  mentions?: TDiscordMention[];
  isTheirs?: boolean;
}) {
  switch (native.type) {
    case "cards":
      return <DiscordCards {...native} {...{ mentions, isTheirs }} />;
    case "call":
      return <CallCard call={native} customer={customer} />;
    case "may-call":
      return <MayCallCard native={native} />;
    case "contact":
      return (
        <ul className={cn(PANEL, "divide-border w-64 max-w-full divide-y")}>
          {native.people.map(({ name, phone }, i) => {
            const digits = phone && normalizeWhatsappNumber(phone);
            return (
              <li key={i} className="flex items-center gap-2.5 p-2 pr-1.5">
                <ContactAvatar name={name} size={36} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{name}</span>
                  {digits ? (
                    <span className="text-muted-foreground truncate text-xs tabular-nums">
                      {formatWhatsappNumber(digits)}
                    </span>
                  ) : null}
                </span>
                {digits ? (
                  <CopyButton value={`+${digits}`} label={t("the number")} />
                ) : null}
              </li>
            );
          })}
        </ul>
      );
    case "location": {
      const { latitude, longitude, name, address, isLive } = native;
      const at = `${latitude},${longitude}`;
      return (
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(at)}`}
          target="_blank"
          rel="noreferrer"
          className={cn(
            PANEL,
            "focus-visible:ring-ring/50 group/place block w-64 max-w-full overflow-hidden no-underline focus-visible:ring-2 focus-visible:outline-none",
          )}
        >
          {/* A sheet of map paper: the real one stays with Google until asked. */}
          <span className="texture-dots bg-foreground/[0.03] grid h-24 place-items-center">
            <Icon
              icon="solar:map-point-bold"
              className="text-destructive size-8 -translate-y-1 transition-transform duration-(--duration-base) group-hover/place:-translate-y-2"
              aria-hidden
            />
          </span>
          <span className="flex items-center gap-2 px-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">
                {name || (isLive ? t("Live location") : t("Location"))}
              </span>
              <span className="text-muted-foreground truncate text-xs tabular-nums">
                {address || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
              </span>
            </span>
            <Icon
              icon="solar:arrow-right-up-linear"
              className="text-subtle-foreground size-4 shrink-0"
              aria-label={t("Open in Google Maps")}
            />
          </span>
        </a>
      );
    }
    case "poll": {
      const votes = Object.values(native.votes ?? {});
      const most = Math.max(
        1,
        ...native.options.map(
          (option) =>
            votes.filter((vote) => vote.options.includes(option)).length,
        ),
      );
      return (
        <div className="flex w-64 max-w-full flex-col gap-2.5">
          <p className="flex items-start gap-1.5 text-sm font-semibold">
            <Icon
              icon="solar:chart-square-linear"
              className="mt-0.5 size-4 shrink-0"
              aria-hidden
            />
            {native.question}
          </p>
          <ul className="flex flex-col gap-2">
            {native.options.map((option) => {
              const who = votes.filter((vote) => vote.options.includes(option));
              return (
                <li key={option} className="flex flex-col gap-1">
                  <span className="flex justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words">{option}</span>
                    <span
                      className="text-muted-foreground shrink-0 text-xs leading-5 tabular-nums"
                      title={who.map(({ name }) => name).join(", ")}
                    >
                      {who.length || ""}
                    </span>
                  </span>
                  <span className="bg-foreground/[0.08] h-1.5 overflow-hidden rounded-full">
                    <span
                      className="bg-foreground/70 block h-full rounded-full transition-[width] duration-(--duration-slow)"
                      style={{ width: `${(who.length / most) * 100}%` }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-subtle-foreground text-xs">
            {votes.length === 0
              ? native.isMultiple
                ? t("Pick any number")
                : t("Pick one")
              : tn(votes.length, "{n} vote", "{n} votes")}
          </p>
        </div>
      );
    }
    case "buttons":
      return (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {native.options.map((option) => (
            <span
              key={option}
              className={cn(
                PANEL,
                "text-muted-foreground inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium",
              )}
            >
              <Icon
                icon="solar:reply-linear"
                className="size-3.5"
                aria-hidden
              />
              {option}
            </span>
          ))}
        </div>
      );
    case "product":
      return (
        <div
          className={cn(
            PANEL,
            "flex w-64 max-w-full items-center gap-2.5 p-2.5",
          )}
        >
          <Icon
            icon="solar:bag-4-linear"
            className="text-muted-foreground size-6 shrink-0"
            aria-hidden
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">{native.title}</span>
            {native.price ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                {money(native.price)}
              </span>
            ) : null}
          </span>
        </div>
      );
    case "order":
      return (
        <div
          className={cn(
            PANEL,
            "flex w-64 max-w-full flex-col gap-2 p-3 text-sm",
          )}
        >
          <p className="flex items-center gap-2 font-semibold">
            <Icon
              icon="solar:cart-large-2-linear"
              className="size-4.5"
              aria-hidden
            />
            {t("Order")} · {tn(native.count, "{n} item", "{n} items")}
          </p>
          {native.items.map((item) => (
            <p key={item.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {item.quantity}× {item.id}
              </span>
              {item.price ? (
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {money(item.price)}
                </span>
              ) : null}
            </p>
          ))}
          {native.total ? (
            <p className="flex justify-between gap-3 border-t pt-2 font-semibold tabular-nums">
              {t("Total")} <span>{money(native.total)}</span>
            </p>
          ) : null}
        </div>
      );
  }
}
