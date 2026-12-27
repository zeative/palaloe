import type { TCrmChannel } from "@palaloe/contracts";

/**
 * A link that opens a chat with the shop's own account, in the app a customer
 * would use. Marketplaces have none.
 */
export function ownAddress({
  type,
  phone,
  instagramUsername,
  externalChannelId,
}: Pick<
  TCrmChannel,
  "type" | "phone" | "instagramUsername" | "externalChannelId"
>): string | null {
  if (type === "WHATSAPP" && phone) return `https://wa.me/${phone}`;
  if (type === "INSTAGRAM" && instagramUsername) {
    return `https://ig.me/m/${encodeURIComponent(instagramUsername)}`;
  }
  if (type === "EMAIL") return `mailto:${externalChannelId}`;
  return null;
}
