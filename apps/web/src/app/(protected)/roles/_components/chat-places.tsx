"use client";

import {
  type TCrmChannel,
  canHaveGroups,
  dmsOf,
  formatWhatsappNumber,
  groupsOf,
  oneChat,
} from "@palaloe/contracts";
import { useState } from "react";
import { SearchField } from "@/components/filters";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSettled } from "@/hooks/use-settled";
import { t, tn } from "@/i18n";
import type { TChat } from "@/services/inbox/types";
import { useChatsToClose, useClosedChats } from "@/services/roles";
import { cn } from "@/utils/classname";
import { Fold, Place, PlacesOf, type TPlaces } from "./place";

type TKind = "groups" | "people";
/** With this many there is something to look for. */
const SEARCH_FROM = 8;

const countOf = ({ data }: ReturnType<typeof useChatsToClose>) =>
  data?.pages[0]?.totalData;
const isGroup = ({ contact }: TChat) => !!contact?.isGroup;

function Chat({ chat, ...places }: TPlaces & { chat: TChat }) {
  const { contact } = chat;
  const name = contact?.name ?? t("Unknown");
  const number = contact?.noWhatsapp
    ? formatWhatsappNumber(contact.noWhatsapp)
    : null;
  return (
    <li>
      <Place
        id={oneChat(chat.id)}
        name={name}
        icon={
          <ContactAvatar
            name={name}
            src={contact?.avatarUrl}
            isGroup={isGroup(chat)}
            size={22}
            className="text-[9px]!"
          />
        }
        {...places}
      >
        {number && number !== name ? (
          <span className="text-subtle-foreground shrink-0 text-xs tabular-nums max-sm:hidden">
            {number}
          </span>
        ) : null}
      </Place>
    </li>
  );
}

/** The groups of an account, or whom it writes with, and each of them. */
function Chats({
  account,
  kind,
  list,
  first,
  search,
  isAlone,
  ...places
}: TPlaces & {
  account: TCrmChannel;
  kind: TKind;
  list: ReturnType<typeof useChatsToClose>;
  /** What was closed already: what someone comes back for. */
  first: TChat[];
  search: string;
  /** With nothing beside it, it needs no name. */
  isAlone?: boolean;
}) {
  const { closed } = places;
  const id = (kind === "groups" ? groupsOf : dmsOf)(account.id);
  const name = kind === "groups" ? t("Groups") : t("Private chats");
  const isShut = closed.has(id);
  const [turned, setTurned] = useState<boolean | null>(null);
  const isUnfolded = isAlone || !!search || (turned ?? first.length > 0);
  const all = countOf(list);
  const isFirst = new Set(search ? [] : first.map((chat) => chat.id));
  const chats = [
    ...(search ? [] : first),
    ...(list.data?.pages ?? [])
      .flatMap(({ entries }) => entries)
      .filter((chat) => !isFirst.has(chat.id)),
  ];
  if (search && all === 0) return null;
  return (
    <section className="border-t px-3 first:border-t-0">
      {isAlone ? null : (
        <Place
          id={id}
          name={name}
          isStrong
          icon={
            <Fold
              label={name}
              isOpen={isUnfolded}
              isShut={isShut}
              onFold={() => setTurned(!isUnfolded)}
            >
              <Icon
                icon={
                  kind === "groups"
                    ? "solar:users-group-rounded-linear"
                    : "solar:chat-round-line-linear"
                }
                className="text-subtle-foreground size-5 shrink-0"
                aria-hidden
              />
            </Fold>
          }
          {...places}
        >
          {all === undefined || isShut ? null : (
            <span className="text-subtle-foreground shrink-0 text-xs tabular-nums">
              {all}
            </span>
          )}
        </Place>
      )}
      {isUnfolded && !isShut ? (
        <ul className={cn("py-1", !isAlone && "pb-3 pl-6")}>
          {list.data
            ? chats.map((chat) => (
                <Chat key={chat.id} chat={chat} {...places} />
              ))
            : [0, 1, 2].map((i) => (
                <li key={i} className="py-2">
                  <Skeleton className="h-5 w-48" />
                </li>
              ))}
          {list.hasNextPage ? (
            <li>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground -ml-2"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage ? t("Loading…") : t("Show more")}
              </Button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}

/** What of an account is open to a role: its groups, its private chats, and each one. */
export function ChatPlaces({
  account,
  role,
  closed,
  onTurn,
  disabled,
}: TPlaces & {
  account: TCrmChannel;
  /** Whose closed chats stand first; none for a new one. */
  role: string | undefined;
}) {
  const { data: first = [], isError } = useClosedChats(account.id, role);
  const [turned, setTurned] = useState<boolean | null>(null);
  const [typed, setTyped] = useState("");
  const search = useSettled(typed.trim());
  /** The ones turned here are of this account as well. */
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const ofThis = new Set([
    ...first.map(({ id }) => oneChat(id)),
    ...touched,
    dmsOf(account.id),
    groupsOf(account.id),
  ]);
  const shut = [...closed].filter((id) => ofThis.has(id)).length;
  const isUnfolded = turned ?? shut > 0;
  const hasGroups = canHaveGroups(account);
  const places = {
    closed,
    disabled,
    onTurn: (id: string) => {
      setTouched((now) => new Set([...now, id]));
      onTurn(id);
    },
  };
  const groups = useChatsToClose(account.id, "groups", search, {
    enabled: isUnfolded && hasGroups,
  });
  const people = useChatsToClose(account.id, "people", search, {
    enabled: isUnfolded,
  });
  const all = (countOf(groups) ?? 0) + (countOf(people) ?? 0);
  // Without the inbox there is nothing of it to choose from.
  if (isError) return null;
  return (
    <PlacesOf
      account={account}
      note={shut > 0 ? tn(shut, "{n} closed", "{n} closed") : null}
      isUnfolded={isUnfolded}
      onFold={() => setTurned(!isUnfolded)}
    >
      {typed || search || all >= SEARCH_FROM ? (
        <div
          className="bg-background sticky top-0 z-10 flex border-b px-2 py-1.5 [&+section]:border-t-0"
          // It is in the form of the role, which Enter would save.
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        >
          <SearchField
            value={typed}
            onChange={setTyped}
            label={t("Search chats")}
            placeholder={t("Search name or number")}
            shortcut={false}
            className="w-full md:first:ml-0"
          />
        </div>
      ) : null}
      {hasGroups ? (
        <Chats
          account={account}
          kind="groups"
          list={groups}
          first={first.filter(isGroup)}
          search={search}
          {...places}
        />
      ) : null}
      <Chats
        account={account}
        kind="people"
        list={people}
        first={first.filter((chat) => !isGroup(chat))}
        search={search}
        isAlone={!hasGroups}
        {...places}
      />
      {people.data && all === 0 && (search || !hasGroups) ? (
        <p className="text-muted-foreground px-3 py-3 text-sm">
          {search ? t("No chats found") : t("No chats yet")}
        </p>
      ) : null}
    </PlacesOf>
  );
}
