"use client";

import {
  type TCrmChannel,
  type TDiscordChannel,
  type TDiscordServer,
  dmsOf,
} from "@palaloe/contracts";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { RoomGlyph } from "@/components/inbox/discord/room";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { PLATFORM_META } from "@/constants/platforms";
import { t, tn } from "@/i18n";
import { useDiscordTree } from "@/services/discord";
import { cn } from "@/utils/classname";

type TPlaces = {
  closed: ReadonlySet<string>;
  /** Opens it again, or closes it. */
  onTurn: (id: string) => void;
  disabled: boolean;
};

/** One thing that is open to them or not. What is in a closed one is closed as well. */
function Place({
  id,
  name,
  icon,
  isStrong,
  isWithin,
  closed,
  onTurn,
  disabled,
  children,
}: TPlaces & {
  id: string;
  name: string;
  icon?: React.ReactNode;
  isStrong?: boolean;
  /** Whether something around it is closed already. */
  isWithin?: boolean;
  /** Beside its name. */
  children?: React.ReactNode;
}) {
  const isOpen = !isWithin && !closed.has(id);
  return (
    <div className="flex min-h-9 items-center gap-2.5 max-md:min-h-11">
      {icon}
      <span
        className={cn(
          "min-w-0 truncate text-sm",
          isStrong && "font-medium",
          !isOpen && "text-subtle-foreground line-through decoration-1",
        )}
      >
        {name}
      </span>
      {children}
      <Switch
        className="ml-auto shrink-0"
        checked={isOpen}
        disabled={disabled || isWithin}
        onCheckedChange={() => onTurn(id)}
        aria-label={name}
      />
    </div>
  );
}

const channelsIn = ({ categories }: TDiscordServer): TDiscordChannel[] =>
  categories.flatMap(({ channels }) => channels);

function Server({ server, ...places }: TPlaces & { server: TDiscordServer }) {
  const { closed } = places;
  const isShut = closed.has(server.id);
  const all = channelsIn(server);
  const shut = server.categories.flatMap((category) =>
    category.name !== null && closed.has(category.id)
      ? category.channels
      : category.channels.filter(({ id }) => closed.has(id)),
  ).length;
  // What was closed in it is what someone comes back for.
  const [isUnfolded, setIsUnfolded] = useState(shut > 0);
  return (
    <li className="border-t first:border-t-0">
      <Place
        id={server.id}
        name={server.name}
        isStrong
        icon={
          <button
            type="button"
            aria-expanded={isUnfolded && !isShut}
            aria-label={t("Channels of {name}", { name: server.name })}
            disabled={isShut}
            onClick={() => setIsUnfolded((now) => !now)}
            className="focus-visible:ring-ring/50 -ml-1 flex items-center gap-1.5 rounded-md p-1 focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon
              icon="solar:alt-arrow-right-linear"
              className={cn(
                "text-subtle-foreground size-3.5 transition-[rotate] duration-(--duration-fast)",
                isUnfolded && !isShut && "rotate-90",
                isShut && "opacity-0",
              )}
              aria-hidden
            />
            <ContactAvatar
              name={server.name}
              src={server.icon}
              size={22}
              className="rounded-md text-[9px]!"
            />
          </button>
        }
        {...places}
      >
        {isShut ? null : (
          <span className="text-subtle-foreground shrink-0 text-xs tabular-nums">
            {shut > 0
              ? `${all.length - shut}/${all.length}`
              : tn(all.length, "{n} channel", "{n} channels")}
          </span>
        )}
      </Place>
      {isUnfolded && !isShut ? (
        <div className="flex flex-col gap-2 pb-3 pl-6">
          {server.categories.map(({ id, name, channels }) => {
            const isWithin = name !== null && closed.has(id);
            return (
              <div key={id}>
                {name ? (
                  <Place id={id} name={name} isStrong {...places} />
                ) : null}
                <ul className={cn(name && "border-l pl-3")}>
                  {channels.map((channel) => (
                    <li key={channel.id}>
                      <Place
                        id={channel.id}
                        name={channel.name}
                        isWithin={isWithin}
                        icon={
                          <RoomGlyph
                            kind={channel.kind}
                            className="text-subtle-foreground size-4 shrink-0"
                          />
                        }
                        {...places}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

/** What of a bot is open to a role: its servers down to each channel, and its DMs. */
export function DiscordPlaces({
  account,
  ...places
}: TPlaces & { account: TCrmChannel }) {
  const { closed } = places;
  const { data, isError } = useDiscordTree(account.id);
  const dms = dmsOf(account.id);
  const shut = [
    dms,
    ...(data?.servers ?? []).flatMap((server) => [
      server.id,
      ...server.categories.map(({ id }) => id),
      ...channelsIn(server).map(({ id }) => id),
    ]),
  ].filter((id) => closed.has(id)).length;
  const [turned, setTurned] = useState<boolean | null>(null);
  // Dozens of servers would push everything else out of sight: open where something is shut.
  const isUnfolded = turned ?? shut > 0;
  // Without the inbox, or without Discord, there is nothing of it to choose from.
  if (isError && !data) return null;
  return (
    <div className="rounded-xl border">
      <button
        type="button"
        aria-expanded={isUnfolded}
        onClick={() => setTurned(!isUnfolded)}
        className={cn(
          "hover:bg-accent/35 focus-visible:ring-ring/50 flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm focus-visible:ring-2 focus-visible:outline-none",
          isUnfolded && "rounded-b-none",
        )}
      >
        <Icon
          icon={PLATFORM_META.DISCORD.logo}
          className="size-4.5 shrink-0"
          aria-hidden
        />
        <span className="min-w-0 truncate font-medium">{account.name}</span>
        {data ? (
          <span className="text-subtle-foreground shrink-0 text-xs tabular-nums">
            {shut > 0
              ? tn(shut, "{n} closed", "{n} closed")
              : tn(data.servers.length, "{n} server", "{n} servers")}
          </span>
        ) : null}
        <Icon
          icon="solar:alt-arrow-right-linear"
          className={cn(
            "text-subtle-foreground ml-auto size-4 shrink-0 transition-[rotate] duration-(--duration-fast)",
            isUnfolded && "rotate-90",
          )}
          aria-hidden
        />
      </button>
      {isUnfolded ? (
        <ul className="custom-scrollbar border-t px-3 md:max-h-[28rem] md:overflow-y-auto">
          {data
            ? data.servers.map((server) => (
                <Server key={server.id} server={server} {...places} />
              ))
            : [0, 1, 2].map((i) => (
                <li key={i} className="py-2">
                  <Skeleton className="h-5 w-48" />
                </li>
              ))}
          <li className="border-t first:border-t-0">
            <Place
              id={dms}
              name={t("Private chats")}
              isStrong
              icon={
                <Icon
                  icon="solar:chat-round-line-linear"
                  className="text-subtle-foreground ml-4.5 size-5 shrink-0"
                  aria-hidden
                />
              }
              {...places}
            />
          </li>
        </ul>
      ) : null}
    </div>
  );
}
