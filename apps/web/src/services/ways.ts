import {
  type TCrmChannel,
  type TCrmContact,
  isViaPhone,
} from "@palaloe/contracts";
import { useMemo } from "react";
import { isOffered, useChannels } from "./channels";

/** Only these let us go first; anywhere else they have to have written. */
type TWhom = Pick<TCrmContact, "email" | "noWhatsapp" | "channelIds">;

const mayGoFirst = (account: TCrmChannel, contact: TWhom) =>
  account.type === "EMAIL"
    ? !!contact.email
    : isViaPhone(account) && !!contact.noWhatsapp;

/**
 * The accounts someone can be written to from, on every platform: where they have
 * a chat, the latest first, then those that let us go first.
 */
export function useWays(contact: TWhom | undefined): TCrmChannel[] {
  const { data } = useChannels();
  return useMemo(() => {
    if (!contact) return [];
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
