import {
  personKeyOf,
  type TCrmEmail,
  type TCrmPlatform,
  type TNamedAt,
} from "@palaloe/contracts";
import * as Discord from "$pkg/discord/names";
import { phoneOf } from "$pkg/whatsapp-web";

/** Who is writing: the same person in a chat of their own and in a group. */

type TContact = {
  id: string;
  noWhatsapp: string | null;
  waUserId: string | null;
  instagramUsername: string | null;
  tiktokUsername: string | null;
  discordId: string | null;
  discordUsername: string | null;
  threadsUsername: string | null;
  email: string | null;
};
export type TWriter = {
  platform: TCrmPlatform;
  contact: TContact;
  /** In a group: the address of who wrote. The contact is the group then. */
  authorId?: string | null;
};
/** A message of theirs. Of an email it says how sure the mailbox is of the sender. */
export type TWritten = { authorId?: string | null; email?: unknown };

/** Whoever wrote this, for `isOfTeam`. */
export const writerOf = (
  { platform, contact }: Pick<TWriter, "platform" | "contact">,
  { authorId = null, email }: TWritten
): TWriter => ({
  platform,
  contact:
    // Anyone can put an address on a mail; only some mailboxes look into it.
    platform === "EMAIL" && !(email as TCrmEmail | null)?.isConfirmed
      ? { ...contact, email: null }
      : contact,
  authorId,
});

/** What is kept about someone goes by this. */
export function personOf({
  contact,
  authorId,
}: Pick<TWriter, "authorId"> & {
  contact: Pick<TContact, "id" | "noWhatsapp" | "waUserId" | "discordId">;
}): string {
  if (Discord.authorOf(authorId)) return authorId as string;
  if (contact.discordId && !authorId) {
    return Discord.authorKey(contact.discordId);
  }
  if (authorId) return `wa:${phoneOf(authorId) ?? authorId}`;
  const known = contact.noWhatsapp ?? contact.waUserId;
  return known ? `wa:${known}` : `contact:${contact.id}`;
}

const named = (at: TNamedAt, name: string | null) => name && `${at}:${name}`;
/** Of who wrote in a channel of a server only the ID is kept with the message. */
const nameOnDiscord = (
  contact: Pick<TContact, "discordUsername">,
  authorId: string | null | undefined
) => (authorId ? Discord.usernameOf(authorId) : contact.discordUsername);

/** What a platform knows whoever wrote in a group by: a number, a username. */
export const addressOf = (authorId: string | null | undefined) =>
  phoneOf(authorId) ?? Discord.usernameOf(authorId);

/** Whether it is one of the shop's own, by what the platform itself says of them. */
export function isOfTeam(
  team: readonly string[],
  { platform, contact, authorId }: TWriter
): boolean {
  if (team.length === 0) return false;
  const said =
    platform === "WHATSAPP"
      ? authorId
        ? phoneOf(authorId)
        : contact.noWhatsapp
      : platform === "INSTAGRAM"
        ? named("instagram", contact.instagramUsername)
        : platform === "TIKTOK"
          ? named("tiktok", contact.tiktokUsername)
          : platform === "EMAIL"
            ? contact.email
            : platform === "DISCORD"
              ? named("discord", nameOnDiscord(contact, authorId))
              : platform === "THREADS"
                ? named("threads", contact.threadsUsername)
                : null;
  const key = said ? personKeyOf(said) : null;
  return key !== null && team.includes(key);
}
