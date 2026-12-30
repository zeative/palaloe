"use client";

import {
  type TCrmChannel,
  type TCrmContact,
  isViaPhone,
} from "@palaloe/contracts";
import { useMemo } from "react";
import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoOf } from "@/constants/platforms";
import { t } from "@/i18n";
import { isOffered, useChannels } from "@/services/channels";
import { besideLogo } from "@/utils/account-tags";
import { useOpenChat } from "../_api";

/** Only these let us go first; anywhere else they have to have written. */
const mayGoFirst = (account: TCrmChannel, contact: TCrmContact) =>
  account.type === "EMAIL"
    ? !!contact.email
    : isViaPhone(account) && !!contact.noWhatsapp;

/**
 * The accounts someone can be written to from, on every platform: where they have
 * a chat, the latest first, then those that let us go first.
 */
function useWays(contact: TCrmContact): TCrmChannel[] {
  const { data } = useChannels();
  return useMemo(() => {
    const accounts = data ?? [];
    const had = contact.channelIds ?? [];
    return [
      ...had.flatMap((id) =>
        accounts.filter((one) => one.id === id && (one.sample || one.canSend)),
      ),
      ...accounts.filter(
        (one) =>
          !had.includes(one.id) && isOffered(one) && mayGoFirst(one, contact),
      ),
    ];
  }, [data, contact]);
}

function useMessage(contact: TCrmContact) {
  const ways = useWays(contact);
  const { mutate, isPending } = useOpenChat();
  return {
    ways,
    isPending,
    /** With one way there is nothing to ask, and with none the server says why. */
    open: (channelId = ways[0]?.id) => mutate({ id: contact.id, channelId }),
  };
}

const LOGO = <Icon icon="solar:chat-round-dots-linear" aria-hidden />;

const Accounts = ({
  ways,
  onPick,
}: {
  ways: TCrmChannel[];
  onPick: (id: string) => void;
}) =>
  ways.map((way) => (
    <DropdownMenuItem key={way.id} onSelect={() => onPick(way.id)}>
      <Icon icon={logoOf(way)} className="size-4" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{besideLogo(way.name)}</span>
      <AccountTag accountId={way.id} className="ml-auto" />
    </DropdownMenuItem>
  ));

const MENU = "max-w-72 min-w-48";

/** A button that opens their chat, or asks from which account when there are several. */
export function MessageButton({
  contact,
  children,
  ...button
}: { contact: TCrmContact } & React.ComponentProps<typeof Button>) {
  const { ways, isPending, open } = useMessage(contact);
  if (ways.length < 2) {
    return (
      <Button {...button} isLoading={isPending} onClick={() => open()}>
        {LOGO}
        {children}
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button {...button} isLoading={isPending}>
          {LOGO}
          {children}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className={MENU}
        onClick={(event) => event.stopPropagation()}
      >
        <Accounts ways={ways} onPick={open} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The same as a line of a menu. */
export function MessageItem({ contact }: { contact: TCrmContact }) {
  const { ways, open } = useMessage(contact);
  const line = (
    <>
      <Icon
        icon="solar:chat-round-dots-linear"
        className="size-4"
        aria-hidden
      />
      {t("Message|write to them")}
    </>
  );
  return ways.length < 2 ? (
    <DropdownMenuItem onSelect={() => open()}>{line}</DropdownMenuItem>
  ) : (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {line}
        <Icon
          icon="solar:alt-arrow-right-linear"
          className="text-subtle-foreground ml-auto size-3.5"
          aria-hidden
        />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className={MENU}>
        <Accounts ways={ways} onPick={open} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
