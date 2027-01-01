import type { TPost } from "@palaloe/contracts";
import { accountOf } from "$pkg/connections";
import { graphRequest, graphUrl, type TInstagramAttachmentType } from ".";

/**
 * A Page of Facebook: what it says in Messenger, `POST /{page-id}/messages`, and under
 * its posts. Every call is the Page's own, with its own token.
 */

/** `from`: which of our Pages, by its ID. */
function page(from: string) {
  const keys = accountOf("facebook", from);
  if (!keys) throw new Error("This Facebook Page is not connected");
  return { id: encodeURIComponent(keys.pageId), token: keys.accessToken };
}

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

async function messages(
  from: string,
  body: Record<string, unknown>
): Promise<{ psid: string | null; messageId: string | null }> {
  const { id, token } = page(from);
  const json = await graphRequest(graphUrl(`${id}/messages`), token, {
    method: "POST",
    body,
  });
  return { psid: text(json.recipient_id), messageId: text(json.message_id) };
}

/** Within 24 hours of what they wrote. Resolves to its `mid`. */
export async function sendText(
  from: string,
  psid: string,
  body: string,
  replyTo?: string | null
): Promise<string | null> {
  const { messageId } = await messages(from, {
    recipient: { id: psid },
    messaging_type: "RESPONSE",
    message: { text: body },
    ...(replyTo ? { reply_to: { mid: replyTo } } : {}),
  });
  return messageId;
}

/** One file, by an address Meta fetches it from. It has no text of its own. */
export async function sendAttachment(
  from: string,
  psid: string,
  type: TInstagramAttachmentType,
  url: string,
  replyTo?: string | null
): Promise<string | null> {
  const { messageId } = await messages(from, {
    recipient: { id: psid },
    messaging_type: "RESPONSE",
    message: { attachment: { type, payload: { url } } },
    ...(replyTo ? { reply_to: { mid: replyTo } } : {}),
  });
  return messageId;
}

/** Writes to whoever commented: once for each comment, within a week. */
export const answerComment = (from: string, commentId: string, body: string) =>
  messages(from, {
    recipient: { comment_id: commentId },
    message: { text: body },
  });

/** Under the comment, for everyone to read. */
export async function replyToComment(
  from: string,
  commentId: string,
  message: string
): Promise<void> {
  const { token } = page(from);
  await graphRequest(
    graphUrl(`${encodeURIComponent(commentId)}/comments`),
    token,
    { method: "POST", body: { message } }
  );
}

export async function typing(from: string, psid: string): Promise<void> {
  await messages(from, { recipient: { id: psid }, sender_action: "typing_on" });
}

/** An empty emoji takes ours back. */
export async function react(
  from: string,
  psid: string,
  messageId: string,
  emoji: string
): Promise<void> {
  await messages(from, {
    recipient: { id: psid },
    sender_action: emoji ? "react" : "unreact",
    payload: { message_id: messageId, ...(emoji ? { reaction: emoji } : {}) },
  });
}

/**
 * What someone who wrote is called. Meta answers an app it has not let see that with
 * nothing, and for some people it has no profile at all.
 */
export async function profile(
  from: string,
  psid: string
): Promise<{ name: string | null; picture: string | null }> {
  const { token } = page(from);
  const json = await graphRequest(
    graphUrl(
      `${encodeURIComponent(psid)}?fields=first_name,last_name,profile_pic`
    ),
    token,
    { method: "GET" }
  );
  const name = [text(json.first_name), text(json.last_name)]
    .filter(Boolean)
    .join(" ");
  return { name: name || null, picture: text(json.profile_pic) };
}

/** The latest posts, or the one with that ID. */
export async function posts(
  from: string,
  id?: string
): Promise<Omit<TPost, "channelId">[]> {
  const at = page(from);
  const query = new URLSearchParams({
    fields: "id,message,permalink_url,full_picture",
    ...(id ? {} : { limit: "24" }),
  });
  const json = await graphRequest(
    graphUrl(`${id ? encodeURIComponent(id) : `${at.id}/posts`}?${query}`),
    at.token,
    { method: "GET" }
  );
  const rows = (id ? [json] : (json.data ?? [])) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: text(row.id) ?? "",
    url: text(row.permalink_url) ?? "",
    caption: (text(row.message) ?? "").slice(0, 200),
    picture: text(row.full_picture),
  }));
}
