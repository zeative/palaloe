import {
  personKeyOf,
  type TCrmEmail,
  type TCrmPlatform,
} from "@palaloe/contracts";
import { phoneOf } from "$pkg/whatsapp-web";

/** Who is writing: the same person in a chat of their own and in a group. */

type TContact = {
  id: string;
  noWhatsapp: string | null;
  waUserId: string | null;
  instagramUsername: string | null;
  tiktokUsername: string | null;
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
  contact: Pick<TContact, "id" | "noWhatsapp" | "waUserId">;
}): string {
  if (authorId) return `wa:${phoneOf(authorId) ?? authorId}`;
  const known = contact.noWhatsapp ?? contact.waUserId;
  return known ? `wa:${known}` : `contact:${contact.id}`;
}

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
        ? contact.instagramUsername && `instagram:${contact.instagramUsername}`
        : platform === "TIKTOK"
          ? contact.tiktokUsername && `tiktok:${contact.tiktokUsername}`
          : platform === "EMAIL"
            ? contact.email
            : null;
  const key = said ? personKeyOf(said) : null;
  return key !== null && team.includes(key);
}
