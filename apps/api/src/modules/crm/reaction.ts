import type { TCrmMessageReaction } from "@palaloe/contracts";

/** One reaction per sender: replaces theirs, or removes it on "". */
export function withReaction(
  current: unknown,
  senderId: string,
  emoji: string,
  senderName?: string
): TCrmMessageReaction[] {
  const list = Array.isArray(current)
    ? (current as TCrmMessageReaction[]).filter(
        (reaction) => reaction && reaction.senderId !== senderId
      )
    : [];
  if (emoji)
    list.push({ emoji, senderId, ...(senderName ? { senderName } : {}) });
  return list;
}
