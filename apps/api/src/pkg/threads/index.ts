import { accountOf } from "$pkg/connections";
import { graphRequest, MetaApiError } from "$pkg/meta";

/**
 * Threads, for what is said under our posts and about us. It has no private messages
 * for apps: everything here is public, and so are the answers.
 *
 * Meta only pushes these to apps it has reviewed, so they are asked for.
 */

const GRAPH = "https://graph.threads.com";
const VERSION = "v1.0";
const at = (path: string, query: Record<string, string> = {}) =>
  `${GRAPH}/${VERSION}/${path}?${new URLSearchParams(query)}`;

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;
/** Shown and linked to, so nothing but an address of the web. */
const address = (value: unknown) => {
  const url = text(value);
  return url?.startsWith("https://") ? url : null;
};
const idIn = (value: unknown) =>
  value && typeof value === "object" && "id" in value && value.id
    ? String(value.id)
    : null;

function keysOf(profileId: string) {
  const keys = accountOf("threads", profileId);
  if (!keys) throw new Error("This Threads profile is not connected");
  return keys;
}

// --- Whose it is ------------------------------------------------------------------

export type TProfile = { id: string; username: string; name: string | null };

export async function whoIs(token: string): Promise<TProfile> {
  const json = await graphRequest(
    at("me", { fields: "id,username,name" }),
    token,
    { method: "GET" }
  );
  const username = text(json.username);
  if (!json.id || !username) {
    throw new MetaApiError("Threads did not say whose token this is", 502);
  }
  return { id: String(json.id), username, name: text(json.name) };
}

/** What it may do, and until when. Null where Threads does not say. */
export async function inspect(
  token: string
): Promise<{ scopes: string[] | null; expiresAt: Date | null }> {
  const json = await graphRequest(
    at("debug_token", { input_token: token }),
    token,
    { method: "GET" }
  );
  const data = (json.data ?? {}) as Record<string, unknown>;
  const ends = Number(data.expires_at);
  return {
    scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : null,
    expiresAt: Number.isFinite(ends) && ends > 0 ? new Date(ends * 1000) : null,
  };
}

/** Another 60 days for a token that is at least a day old. */
export async function renew(
  token: string
): Promise<{ token: string; expiresAt: Date }> {
  const query = new URLSearchParams({
    grant_type: "th_refresh_token",
    access_token: token,
  });
  const json = await graphRequest(
    `${GRAPH}/refresh_access_token?${query}`,
    token,
    { method: "GET" }
  );
  const renewed = text(json.access_token);
  const seconds = Number(json.expires_in);
  if (!renewed || !Number.isFinite(seconds) || seconds <= 0) {
    throw new MetaApiError("Threads returned no new token", 502);
  }
  return { token: renewed, expiresAt: new Date(Date.now() + seconds * 1000) };
}

// --- What is said -----------------------------------------------------------------

export type TPosted = {
  id: string;
  /** Null for someone with a private profile. */
  username: string | null;
  text: string;
  at: Date;
  link: string | null;
  media: { type: "image" | "video"; url: string } | null;
  /** What it is under, and what it answers. Null for a post of its own. */
  rootId: string | null;
  repliedTo: string | null;
  isOurs: boolean;
  hasReplies: boolean;
  /** Only said of who replied to us directly. */
  picture: string | null;
};

const FIELDS =
  "id,text,username,permalink,timestamp,media_type,media_url,gif_url,has_replies,root_post,replied_to,is_reply_owned_by_me,profile_picture_url";

function posted(row: Record<string, unknown>): TPosted | null {
  const at = new Date(String(row.timestamp));
  if (!row.id || Number.isNaN(at.getTime())) return null;
  const url = address(row.media_url);
  const gif = address(row.gif_url);
  return {
    id: String(row.id),
    username: text(row.username),
    text: text(row.text) ?? "",
    at,
    link: address(row.permalink),
    media: gif
      ? { type: "image", url: gif }
      : url && row.media_type !== "AUDIO"
        ? { type: row.media_type === "VIDEO" ? "video" : "image", url }
        : null,
    rootId: idIn(row.root_post),
    repliedTo: idIn(row.replied_to),
    isOurs: row.is_reply_owned_by_me === true,
    hasReplies: row.has_replies === true,
    picture: address(row.profile_picture_url),
  };
}

const PAGE = 50;
/** The newest first, back to `since` and no further than `pages` of them. */
async function list(
  profileId: string,
  path: string,
  since: Date,
  pages = 1,
  extra: Record<string, string> = {}
): Promise<TPosted[]> {
  const { accessToken } = keysOf(profileId);
  const found: TPosted[] = [];
  let after: string | null = null;
  for (let page = 0; page < pages; page++) {
    const json = await graphRequest(
      at(path, {
        fields: FIELDS,
        limit: String(PAGE),
        ...extra,
        ...(after ? { after } : {}),
      }),
      accessToken,
      { method: "GET" }
    );
    const rows = (Array.isArray(json.data) ? json.data : []) as Record<
      string,
      unknown
    >[];
    const read = rows.map(posted).filter((one) => one !== null);
    found.push(...read.filter((one) => one.at >= since));
    const paging = json.paging as
      | { cursors?: { after?: string }; next?: string }
      | undefined;
    after = paging?.cursors?.after ?? null;
    const last = read.at(-1);
    if (!after || rows.length < PAGE || !last || last.at < since) break;
  }
  return found;
}

const EVER = new Date(0);
const asOurs = (found: TPosted[]) =>
  found.map((one) => ({ ...one, isOurs: true }));
/** The latest of what we posted ourselves. */
export const ours = async (profileId: string) =>
  asOurs(await list(profileId, "me/threads", EVER));
/** The latest of what we replied, under anyone's post. */
export const ourReplies = async (profileId: string) =>
  asOurs(await list(profileId, "me/replies", EVER));
/** Everything under a post of ours, however deep. */
export const under = (profileId: string, postId: string, since: Date) =>
  list(profileId, `${encodeURIComponent(postId)}/conversation`, since, 4, {
    reverse: "true",
  });
/** What was replied to a reply of ours under someone else's. */
export const repliesTo = (profileId: string, replyId: string, since: Date) =>
  list(profileId, `${encodeURIComponent(replyId)}/replies`, since, 2, {
    reverse: "true",
  });
/** Where somebody names us. */
export const mentions = (profileId: string, since: Date) =>
  list(profileId, "me/mentions", since, 2);

// --- Saying something -------------------------------------------------------------

/** How often, and for how long, it is asked whether a file has arrived there. */
export const patience = { everyMs: 3_000, times: 40 };

/** Replies for everyone to read. Resolves to its ID. */
export async function reply(
  profileId: string,
  to: string,
  body: string,
  media?: { type: "image" | "video"; url: string }
): Promise<string | null> {
  const { accessToken } = keysOf(profileId);
  const made = await graphRequest(at("me/threads"), accessToken, {
    method: "POST",
    body: {
      media_type: media ? media.type.toUpperCase() : "TEXT",
      reply_to_id: to,
      ...(body ? { text: body } : {}),
      ...(media
        ? { [media.type === "image" ? "image_url" : "video_url"]: media.url }
        : { auto_publish_text: true }),
    },
  });
  const id = made.id ? String(made.id) : null;
  if (!media || !id) return id;
  await arrived(id, accessToken);
  const out = await graphRequest(at("me/threads_publish"), accessToken, {
    method: "POST",
    body: { creation_id: id },
  });
  return out.id ? String(out.id) : null;
}

/** Threads fetches the file itself, which takes it a moment. */
async function arrived(container: string, token: string): Promise<void> {
  for (let i = 0; i < patience.times; i++) {
    const json = await graphRequest(
      at(encodeURIComponent(container), { fields: "status,error_message" }),
      token,
      { method: "GET" }
    );
    if (json.status === "FINISHED" || json.status === "PUBLISHED") return;
    if (json.status === "ERROR" || json.status === "EXPIRED") {
      const why = text(json.error_message)?.toLowerCase().replaceAll("_", " ");
      throw new MetaApiError(why ?? "Threads did not take the file", 422);
    }
    await Bun.sleep(patience.everyMs);
  }
  throw new MetaApiError("Threads is still working on the file", 504);
}

/** Takes back one of ours. */
export async function remove(profileId: string, id: string): Promise<void> {
  const { accessToken } = keysOf(profileId);
  await graphRequest(at(encodeURIComponent(id)), accessToken, {
    method: "DELETE",
  });
}
